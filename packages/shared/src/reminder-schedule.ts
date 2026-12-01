import type { ReminderSpec } from './types.js';

/** Default reminder schedule, relative to the moment a trial ends. */
export const DEFAULT_REMINDER_SCHEDULE: ReminderSpec[] = [
  {
    key: 't_minus_3_days',
    label: '3 days before it ends',
    offsetMinutes: -3 * 24 * 60,
    channel: 'push',
    enabled: true,
  },
  {
    key: 't_minus_1_day',
    label: '1 day before it ends',
    offsetMinutes: -24 * 60,
    channel: 'push',
    enabled: true,
  },
  {
    key: 't_minus_2_hours',
    label: '2 hours before it ends',
    offsetMinutes: -2 * 60,
    channel: 'push',
    enabled: true,
  },
  {
    key: 't_minus_0',
    label: 'The moment it ends',
    offsetMinutes: 0,
    channel: 'push',
    enabled: true,
  },
  {
    key: 'post_charge',
    label: 'After it ends — "Did I get charged?"',
    offsetMinutes: 2 * 60,
    channel: 'email',
    enabled: true,
  },
];

export const REMINDER_KEYS = DEFAULT_REMINDER_SCHEDULE.map((r) => r.key);

/** A reminder whose absolute time already passed is never scheduled. */
export function isReminderDueInFuture(remindAt: Date, now: Date): boolean {
  return remindAt.getTime() > now.getTime();
}

export function buildReminderRows(
  trialEndAt: Date,
  schedule: ReminderSpec[] = DEFAULT_REMINDER_SCHEDULE,
  now: Date = new Date(),
): { remind_at: string; channel: ReminderSpec['channel'] }[] {
  return schedule
    .filter((spec) => spec.enabled !== false)
    .map((spec) => ({
      remind_at: new Date(trialEndAt.getTime() + spec.offsetMinutes * 60_000).toISOString(),
      channel: spec.channel,
    }))
    .filter((row) => isReminderDueInFuture(new Date(row.remind_at), now));
}

/** Merge a user-customized schedule over the defaults (by key). */
export function mergeSchedule(
  custom: Partial<ReminderSpec>[] | undefined | null,
  base: ReminderSpec[] = DEFAULT_REMINDER_SCHEDULE,
): ReminderSpec[] {
  if (!custom || custom.length === 0) return base;
  const byKey = new Map(custom.map((spec) => [spec.key, spec]));
  return base.map((spec) => {
    const override = byKey.get(spec.key);
    if (!override) return spec;
    return {
      ...spec,
      offsetMinutes: typeof override.offsetMinutes === 'number' ? override.offsetMinutes : spec.offsetMinutes,
      channel: override.channel === 'email' || override.channel === 'push' ? override.channel : spec.channel,
      enabled: typeof override.enabled === 'boolean' ? override.enabled : spec.enabled,
    };
  });
}
