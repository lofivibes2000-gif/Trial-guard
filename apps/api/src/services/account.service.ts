import type { Db } from '@trialguard/db';
import { toCsv } from '@trialguard/shared';
import type { TrialRow } from './rows.js';

export interface DeletionReport {
  users: number;
  trials: number;
  reminders: number;
  email_ingests: number;
  subscriptions: number;
  ad_events: number;
  push_subscriptions: number;
  sessions: number;
}

/** CSV export + hard deletion of every trace of the account. */
export class AccountService {
  constructor(private readonly db: Db) {}

  /** All trials for the account as a CSV document. */
  async exportCsv(userId: string): Promise<string> {
    const trials = await this.db.asUser(userId, async (tx) => {
      const res = await tx.query<TrialRow>('select * from trials order by trial_end_at asc', []);
      return res.rows;
    });

    const header = [
      'Service',
      'Trial ends (UTC)',
      'Charge amount',
      'Currency',
      'Status',
      'Source',
      'Cancellation URL',
      'Cancellation phone',
      'Notes',
      'Created (UTC)',
    ];

    const rows = trials.map((t) => [
      t.service_name,
      new Date(t.trial_end_at).toISOString(),
      t.charge_amount === null ? '' : String(t.charge_amount),
      t.currency ?? '',
      t.status,
      t.source,
      t.cancellation_url ?? '',
      t.cancellation_phone ?? '',
      t.notes ?? '',
      new Date(t.created_at).toISOString(),
    ]);

    return toCsv([header, ...rows]);
  }

  /** Hard-deletes the account and everything attached to it. */
  async deleteAccount(userId: string): Promise<DeletionReport> {
    const report: DeletionReport = {
      users: 0,
      trials: 0,
      reminders: 0,
      email_ingests: 0,
      subscriptions: 0,
      ad_events: 0,
      push_subscriptions: 0,
      sessions: 0,
    };

    const count = async (sql: string, params: unknown[]): Promise<number> => {
      const res = await this.db.query<{ count: string }>(sql, params);
      return Number(res.rows[0]?.count ?? '0');
    };

    report.trials = await count('select count(*)::text as count from trials where user_id = $1', [userId]);
    report.reminders = await count(
      `select count(*)::text as count from reminders r join trials t on t.id = r.trial_id where t.user_id = $1`,
      [userId],
    );
    report.email_ingests = await count('select count(*)::text as count from email_ingests where user_id = $1', [userId]);
    report.subscriptions = await count('select count(*)::text as count from subscriptions where user_id = $1', [userId]);
    report.ad_events = await count('select count(*)::text as count from ad_events where user_id = $1', [userId]);
    report.push_subscriptions = await count('select count(*)::text as count from push_subscriptions where user_id = $1', [
      userId,
    ]);
    report.sessions = await count('select count(*)::text as count from sessions where user_id = $1', [userId]);

    // Order matters only where cascades do not apply.
    await this.db.query('delete from reminders where trial_id in (select id from trials where user_id = $1)', [userId]);
    await this.db.query('delete from trials where user_id = $1', [userId]);
    await this.db.query('delete from email_ingests where user_id = $1', [userId]);
    await this.db.query('delete from subscriptions where user_id = $1', [userId]);
    await this.db.query('delete from ad_events where user_id = $1', [userId]);
    await this.db.query('delete from push_subscriptions where user_id = $1', [userId]);
    await this.db.query('delete from sessions where user_id = $1', [userId]);
    await this.db.query('delete from auth_tokens where user_id = $1', [userId]);
    await this.db.query('delete from users where id = $1', [userId]);

    report.users = await count('select count(*)::text as count from users where id = $1', [userId]);
    return report;
  }
}
