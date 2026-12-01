import type { Db, Queryable } from '@trialguard/db';
import type { CancellationInstructions, ReminderSpec, TrialSource, TrialStatus, TrialWithMeta } from '@trialguard/shared';
import { ApiError } from '../lib/errors.js';
import { InstructionsService } from './instructions.service.js';
import type { ReminderRow, TrialRow } from './rows.js';
import { toIso } from './rows.js';

export interface CreateTrialInput {
  service_name: string;
  trial_end_at: string;
  charge_amount?: number | null;
  currency?: string | null;
  cancellation_url?: string | null;
  cancellation_phone?: string | null;
  notes?: string | null;
  source?: TrialSource;
}

export interface UpdateTrialInput {
  service_name?: string;
  trial_end_at?: string;
  charge_amount?: number | null;
  currency?: string | null;
  cancellation_url?: string | null;
  cancellation_phone?: string | null;
  notes?: string | null;
  status?: TrialStatus;
}

export interface TrialServiceOptions {
  freeTrialLimit: number;
}

export class TrialService {
  constructor(
    private readonly db: Db,
    private readonly instructions: InstructionsService,
    private readonly options: TrialServiceOptions,
  ) {}

  /** Every trial for the user, ordered by urgency. */
  async list(userId: string): Promise<TrialWithMeta[]> {
    const instructionList = await this.instructions.listAll();
    const byName = new Map(instructionList.map((i) => [i.service_name.toLowerCase(), i]));

    return this.db.asUser(userId, async (tx) => {
      const trialsRes = await tx.query<TrialRow>(
        `select * from trials
         order by case status when 'active' then 0 when 'needs_review' then 1 when 'charged' then 2 else 3 end,
                  trial_end_at asc`,
      );
      const ids = trialsRes.rows.map((t) => t.id);
      const remindersRes =
        ids.length > 0
          ? await tx.query<ReminderRow>('select * from reminders where trial_id = any($1::uuid[]) order by remind_at asc', [
              ids,
            ])
          : { rows: [] as ReminderRow[], rowCount: 0 };

      return trialsRes.rows.map((trial) =>
        toTrialWithMeta(
          trial,
          remindersRes.rows.filter((r) => r.trial_id === trial.id),
          byName.get(trial.service_name.toLowerCase()) ?? null,
        ),
      );
    });
  }

  async get(userId: string, trialId: string): Promise<TrialWithMeta | null> {
    const all = await this.list(userId);
    return all.find((t) => t.id === trialId) ?? null;
  }

  async countActive(userId: string): Promise<number> {
    const res = await this.db.asUser(userId, async (tx) => {
      const r = await tx.query<{ count: string }>(
        `select count(*)::text as count from trials where status = 'active'`,
      );
      return Number(r.rows[0]?.count ?? '0');
    });
    return res;
  }

  /**
   * Creates a trial.
   *
   * `autoActivate` is false for free accounts that reached us through email
   * forwarding (a Premium feature): the trial is parked in `needs_review` so
   * nothing is lost, and the user confirms it manually.
   */
  async create(
    userId: string,
    input: CreateTrialInput,
    opts: { premium: boolean; autoActivate: boolean; schedule: ReminderSpec[]; emailRemindersEnabled: boolean },
  ): Promise<TrialWithMeta> {
    if (!opts.premium) {
      const activeCount = await this.countActive(userId);
      if (activeCount >= this.options.freeTrialLimit) {
        throw ApiError.freeTrialLimit(this.options.freeTrialLimit, activeCount);
      }
    }

    const status: TrialStatus = opts.autoActivate ? 'active' : 'needs_review';
    const source: TrialSource = input.source ?? 'manual';

    return this.db.asUser(userId, async (tx) => {
      const inserted = await tx.query<TrialRow>(
        `insert into trials
           (user_id, service_name, trial_end_at, charge_amount, currency, cancellation_url, cancellation_phone, notes, status, source)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         returning *`,
        [
          userId,
          input.service_name.trim(),
          input.trial_end_at,
          input.charge_amount ?? null,
          input.currency ?? null,
          input.cancellation_url ?? null,
          input.cancellation_phone ?? null,
          input.notes ?? null,
          status,
          source,
        ],
      );
      const trial = inserted.rows[0];

      let reminders: ReminderRow[] = [];
      if (status === 'active') {
        reminders = await this.scheduleReminders(tx, trial, opts.schedule, opts.emailRemindersEnabled);
      }
      return toTrialWithMeta(trial, reminders, null);
    });
  }

  /** Updates a trial. Changing the end time re-creates the reminder schedule. */
  async update(
    userId: string,
    trialId: string,
    patch: UpdateTrialInput,
    opts: { premium: boolean; schedule: ReminderSpec[]; emailRemindersEnabled: boolean },
  ): Promise<TrialWithMeta> {
    return this.db.asUser(userId, async (tx) => {
      const existingRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const trial = existingRes.rows[0];
      if (!trial) throw ApiError.notFound('Trial not found.');

      // Confirming a review item moves it to active — that is when the free
      // tier limit applies.
      if (patch.status === 'active' && trial.status !== 'active' && !opts.premium) {
        const countRes = await tx.query<{ count: string }>(
          `select count(*)::text as count from trials where status = 'active'`,
        );
        const activeCount = Number(countRes.rows[0]?.count ?? '0');
        if (activeCount >= this.options.freeTrialLimit) {
          throw ApiError.freeTrialLimit(this.options.freeTrialLimit, activeCount);
        }
      }

      const fields: string[] = [];
      const values: unknown[] = [];
      const push = (column: string, value: unknown) => {
        values.push(value);
        fields.push(`${column} = $${values.length}`);
      };

      if (patch.service_name !== undefined) push('service_name', patch.service_name.trim());
      if (patch.trial_end_at !== undefined) push('trial_end_at', patch.trial_end_at);
      if (patch.charge_amount !== undefined) push('charge_amount', patch.charge_amount);
      if (patch.currency !== undefined) push('currency', patch.currency);
      if (patch.cancellation_url !== undefined) push('cancellation_url', patch.cancellation_url);
      if (patch.cancellation_phone !== undefined) push('cancellation_phone', patch.cancellation_phone);
      if (patch.notes !== undefined) push('notes', patch.notes);
      if (patch.status !== undefined) push('status', patch.status);

      if (fields.length > 0) {
        values.push(trialId);
        await tx.query(`update trials set ${fields.join(', ')} where id = $${values.length}`, values);
      }

      const endChanged = patch.trial_end_at !== undefined && toIso(trial.trial_end_at) !== toIso(patch.trial_end_at);
      const becameActive = patch.status === 'active' && trial.status !== 'active';

      if (endChanged || becameActive) {
        await tx.query(`delete from reminders where trial_id = $1 and status = 'pending'`, [trialId]);
        const refreshed = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
        if (refreshed.rows[0] && refreshed.rows[0].status === 'active') {
          await this.scheduleReminders(tx, refreshed.rows[0], opts.schedule, opts.emailRemindersEnabled);
        }
      }

      const finalRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const remindersRes = await tx.query<ReminderRow>('select * from reminders where trial_id = $1 order by remind_at asc', [
        trialId,
      ]);
      const instruction = await this.instructions.findByService(finalRes.rows[0].service_name);
      return toTrialWithMeta(finalRes.rows[0], remindersRes.rows, instruction);
    });
  }

  /**
   * Marks a trial as cancelled: the reminders are cancelled and the trial is
   * archived. Returns the cancellation instructions for the service.
   */
  async markCancelled(userId: string, trialId: string): Promise<TrialWithMeta> {
    return this.db.asUser(userId, async (tx) => {
      const existingRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const trial = existingRes.rows[0];
      if (!trial) throw ApiError.notFound('Trial not found.');

      await tx.query(`update trials set status = 'cancelled' where id = $1`, [trialId]);
      await tx.query(`update reminders set status = 'cancelled' where trial_id = $1 and status = 'pending'`, [trialId]);

      const finalRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const remindersRes = await tx.query<ReminderRow>('select * from reminders where trial_id = $1 order by remind_at asc', [
        trialId,
      ]);
      const instruction = await this.instructions.findByService(finalRes.rows[0].service_name);
      return toTrialWithMeta(finalRes.rows[0], remindersRes.rows, instruction);
    });
  }

  /** The user answers the post-charge check: charged or not. */
  async reportCharge(userId: string, trialId: string, charged: boolean): Promise<TrialWithMeta> {
    return this.db.asUser(userId, async (tx) => {
      const existingRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const trial = existingRes.rows[0];
      if (!trial) throw ApiError.notFound('Trial not found.');

      const nextStatus: TrialStatus = charged ? 'charged' : 'cancelled';
      await tx.query('update trials set status = $2 where id = $1', [trialId, nextStatus]);
      await tx.query(`update reminders set status = 'cancelled' where trial_id = $1 and status = 'pending'`, [trialId]);

      const finalRes = await tx.query<TrialRow>('select * from trials where id = $1', [trialId]);
      const remindersRes = await tx.query<ReminderRow>('select * from reminders where trial_id = $1 order by remind_at asc', [
        trialId,
      ]);
      const instruction = await this.instructions.findByService(finalRes.rows[0].service_name);
      return toTrialWithMeta(finalRes.rows[0], remindersRes.rows, instruction);
    });
  }

  private async scheduleReminders(
    tx: Queryable,
    trial: TrialRow,
    schedule: ReminderSpec[],
    emailRemindersEnabled: boolean,
  ): Promise<ReminderRow[]> {
    const endAt = new Date(trial.trial_end_at);
    const created: ReminderRow[] = [];

    for (const spec of schedule) {
      if (spec.enabled === false) continue;
      const remindAt = new Date(endAt.getTime() + spec.offsetMinutes * 60_000);
      // Reminders whose moment already passed are never scheduled.
      if (remindAt.getTime() <= Date.now()) continue;
      const kind: 'standard' | 'post_charge' = spec.offsetMinutes > 0 ? 'post_charge' : 'standard';
      const channel = spec.channel === 'email' && !emailRemindersEnabled ? 'push' : spec.channel;
      const inserted = await tx.query<ReminderRow>(
        `insert into reminders (trial_id, remind_at, channel, status, kind) values ($1, $2, $3, 'pending', $4) returning *`,
        [trial.id, remindAt.toISOString(), channel, kind],
      );
      created.push(inserted.rows[0]);
    }
    return created;
  }
}

export function toTrialWithMeta(
  trial: TrialRow,
  reminders: ReminderRow[],
  instructions: CancellationInstructions | null,
): TrialWithMeta {
  return {
    id: trial.id,
    user_id: trial.user_id,
    service_name: trial.service_name,
    trial_end_at: toIso(trial.trial_end_at) ?? trial.trial_end_at as unknown as string,
    charge_amount: trial.charge_amount === null ? null : Number(trial.charge_amount),
    currency: trial.currency,
    cancellation_url: trial.cancellation_url,
    cancellation_phone: trial.cancellation_phone,
    notes: trial.notes,
    status: trial.status,
    source: trial.source,
    created_at: toIso(trial.created_at) ?? String(trial.created_at),
    updated_at: toIso(trial.updated_at) ?? String(trial.updated_at),
    reminders: reminders.map((r) => ({
      id: r.id,
      trial_id: r.trial_id,
      remind_at: toIso(r.remind_at) ?? String(r.remind_at),
      channel: r.channel,
      sent_at: toIso(r.sent_at),
      status: r.status,
    })),
    instructions,
    msRemaining: new Date(trial.trial_end_at).getTime() - Date.now(),
    needsReview: trial.status === 'needs_review',
  };
}
