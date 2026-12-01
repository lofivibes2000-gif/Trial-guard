import { describe, expect, it } from 'vitest';
import { buildReminderRows, DEFAULT_REMINDER_SCHEDULE, mergeSchedule } from '../src/reminder-schedule.js';
import { formatCountdown, countdownParts } from '../src/time.js';
import { parseAmount } from '../src/money.js';
import { toCsv } from '../src/csv.js';

describe('reminder schedule', () => {
  it('has the five product defaults', () => {
    expect(DEFAULT_REMINDER_SCHEDULE.map((s) => s.key)).toEqual([
      't_minus_3_days',
      't_minus_1_day',
      't_minus_2_hours',
      't_minus_0',
      'post_charge',
    ]);
  });

  it('drops reminders whose moment already passed', () => {
    const now = new Date('2026-01-10T00:00:00.000Z');
    const end = new Date('2026-01-12T00:00:00.000Z');
    const rows = buildReminderRows(end, DEFAULT_REMINDER_SCHEDULE, now);
    // T-3 days is already in the past for a 2-day trial.
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.remind_at)).not.toContain('2026-01-09T00:00:00.000Z');
  });

  it('lets the user turn a reminder off', () => {
    const custom = mergeSchedule([{ key: 't_minus_3_days', enabled: false }]);
    const end = new Date(Date.now() + 30 * 86_400_000);
    const rows = buildReminderRows(end, custom, new Date());
    expect(rows).toHaveLength(4);
  });
});

describe('countdown formatting', () => {
  it('formats days, hours and minutes', () => {
    expect(formatCountdown(3 * 86_400_000 + 4 * 3_600_000 + 12 * 60_000)).toBe('3d 4h 12m');
    expect(formatCountdown(2 * 3_600_000 + 15 * 60_000)).toBe('2h 15m');
    expect(formatCountdown(-1000)).toBe('Ended');
  });

  it('marks the end of the trial', () => {
    expect(countdownParts(0).expired).toBe(true);
    expect(countdownParts(1).expired).toBe(false);
  });
});

describe('money parsing', () => {
  it('reads symbol, code and bare amounts', () => {
    expect(parseAmount('costs $14.99')).toEqual({ amount: 14.99, currency: 'USD' });
    expect(parseAmount('costs €9,99')).toEqual({ amount: 9.99, currency: 'EUR' });
    expect(parseAmount('costs 9.99 USD')).toEqual({ amount: 9.99, currency: 'USD' });
    expect(parseAmount('nothing here')).toEqual({ amount: null, currency: null });
  });
});

describe('csv', () => {
  it('quotes cells that need it', () => {
    const csv = toCsv([['Service', 'Notes'], ['Netflix', 'Free, trial "now"']]);
    expect(csv).toBe('Service,Notes\r\nNetflix,"Free, trial ""now"""');
  });
});
