import type { Db, Queryable } from '@trialguard/db';
import type { PushAdapter } from '../adapters/push.adapter.js';
import type { MailAdapter } from '../adapters/mail.adapter.js';
import { buildReminderMessage } from '../lib/messages.js';
import type { ReminderRow, TrialRow } from './rows.js';

export interface DueReminder {
  id: string;
  trial_id: string;
  remind_at: Date | string;
  channel: 'push' | 'email';
  kind: 'standard' | 'post_charge';
  user_id: string;
  user_email: string;
  service_name: string;
  trial_end_at: Date | string;
}

export interface DispatchResult {
  due: number;
  sent: number;
  failed: number;
  items: { reminder_id: string; trial_id: string; service: string; channel: string; ok: boolean }[];
}

export interface CustomReminderInput {
  remind_at: string;
  channel: 'push' | 'email';
}

export class ReminderService {
  constructor(
    private readonly db: Db,
    private readonly push: PushAdapter,
    private readonly mail: MailAdapter,
    private readonly webAppUrl: string,
  ) {}

  async listForTrial(userId: string, trialId: string): Promise<ReminderRow[]> {
    return this.db.asUser(userId, async (tx) => {
      const res = await tx.query<ReminderRow>('select * from reminders where trial_id = $1 order by remind_at asc', [
        trialId,
      ]);
      return res.rows;
    });
  }

  /** Replaces the pending reminders of a trial with a user-edited schedule. */
  async replaceForTrial(userId: string, trialId: string, reminders: CustomReminderInput[]): Promise<ReminderRow[]> {
    return this.db.asUser(userId, async (tx) => {
      const trialRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      if (!trialRes.rows[0]) return [];
      await tx.query(`delete from reminders where trial_id = $1 and status = 'pending'`, [trialId]);
      for (const reminder of reminders) {
        await tx.query(
          `insert into reminders (trial_id, remind_at, channel, status, kind) values ($1, $2, $3, 'pending', 'standard')`,
          [trialId, reminder.remind_at, reminder.channel],
        );
      }
      const res = await tx.query<ReminderRow>('select * from reminders where trial_id = $1 order by remind_at asc', [
        trialId,
      ]);
      return res.rows;
    });
  }

  /**
   * Sends every reminder that is due. Runs with elevated privileges because it
   * spans all users — it only reads and writes reminder/trial rows.
   */
  async dispatchDue(now: Date = new Date()): Promise<DispatchResult> {
    const dueRes = await this.db.query<DueReminder>(
      `select r.id, r.trial_id, r.remind_at, r.channel, r.kind,
              t.user_id, u.email as user_email, t.service_name, t.trial_end_at
       from reminders r
       join trials t on t.id = r.trial_id
       join users u on u.id = t.user_id
       where r.status = 'pending' and r.remind_at <= $1 and t.status = 'active'
       order by r.remind_at asc
       limit 500`,
      [now.toISOString()],
    );

    const result: DispatchResult = { due: dueRes.rows.length, sent: 0, failed: 0, items: [] };

    for (const due of dueRes.rows) {
      const trial: TrialRow = {
        id: due.trial_id,
        user_id: due.user_id,
        service_name: due.service_name,
        trial_end_at: due.trial_end_at,
        charge_amount: null,
        currency: null,
        cancellation_url: null,
        cancellation_phone: null,
        notes: null,
        status: 'active',
        source: 'manual',
        created_at: new Date(),
        updated_at: new Date(),
      };
      const message = buildReminderMessage(trial, due.kind ?? 'standard', this.webAppUrl);
      let ok = false;
      try {
        if (due.channel === 'email') {
          await this.mail.send({
            to: due.user_email,
            subject: message.emailSubject,
            text: message.emailBody,
          });
        } else {
          const pushed = await this.push.send(due.user_id, {
            title: message.title,
            body: message.body,
            url: message.url,
            data: { trial_id: due.trial_id },
          });
          ok = pushed.delivered > 0;
        }
        ok = true;
      } catch (err) {
        ok = false;
        console.error(`[cron] failed to deliver reminder ${due.id}:`, (err as Error).message);
      }

      await this.db.query(
        `update reminders set status = $2, sent_at = now() where id = $1`,
        [due.id, ok ? 'sent' : 'failed'],
      );

      if (ok) result.sent += 1;
      else result.failed += 1;
      result.items.push({
        reminder_id: due.id,
        trial_id: due.trial_id,
        service: due.service_name,
        channel: due.channel,
        ok,
      });
    }

    return result;
  }
}
