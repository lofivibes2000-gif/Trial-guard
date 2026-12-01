import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, grantPremium, inDays, signIn } from './helpers.js';

describe('reminder scheduling', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('schedules the default reminders at the configured offsets', async () => {
    const user = await signIn(ctx.app, 'reminders@trialguard.app');
    const endAt = new Date(Date.now() + 10 * 86_400_000);

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Adobe', trial_end_at: endAt.toISOString() },
    });

    const reminders = res.json().trial.reminders as { remind_at: string; channel: string }[];
    const offsets = reminders
      .map((r) => Math.round((new Date(r.remind_at).getTime() - endAt.getTime()) / 60_000))
      .sort((a, b) => a - b);

    expect(offsets).toEqual([-4320, -1440, -120, 0, 120]);
  });

  it('never schedules a reminder for a moment that already passed', async () => {
    const user = await signIn(ctx.app, 'past@trialguard.app');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Calm', trial_end_at: inDays(1) },
    });

    const reminders = res.json().trial.reminders as { remind_at: string }[];
    const offsets = reminders.map((r) => Math.round((new Date(r.remind_at).getTime() - Date.now()) / 60_000));
    expect(offsets.every((o) => o > 0)).toBe(true);
    // T-3 days and T-1 day are already in the past for a 1-day trial.
    expect(reminders).toHaveLength(3);
  });

  it('dispatches due reminders and deep-links to the trial', async () => {
    const user = await signIn(ctx.app, 'dispatch@trialguard.app');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Notion', trial_end_at: inDays(2) },
    });
    const trial = res.json().trial;
    const reminderId = trial.reminders[0].id;

    // Make the first reminder due.
    await ctx.db.query('update reminders set remind_at = now() - interval \'1 minute\' where id = $1', [reminderId]);

    const cron = await ctx.app.inject({
      method: 'POST',
      url: '/internal/cron/dispatch-reminders',
      headers: { 'x-cron-secret': ctx.env.cron.secret },
    });
    expect(cron.statusCode).toBe(200);
    expect(cron.json().sent).toBeGreaterThanOrEqual(1);

    const outbox = await ctx.db.query<{ body: string; payload: unknown }>(
      `select body, payload from mock_outbox where channel = 'push' order by created_at desc limit 1`,
    );
    expect(outbox.rows.length).toBe(1);
    expect(outbox.rows[0].body).toContain('Notion');
    const payload =
      typeof outbox.rows[0].payload === 'string' ? JSON.parse(outbox.rows[0].payload) : outbox.rows[0].payload;
    expect(payload).toMatchObject({ trial_id: trial.id });

    const sent = await ctx.db.query<{ status: string }>('select status from reminders where id = $1', [reminderId]);
    expect(sent.rows[0].status).toBe('sent');
  });

  it('refuses a dispatch without the cron secret', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/internal/cron/dispatch-reminders',
      headers: { 'x-cron-secret': 'wrong' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('lets premium users edit the reminder times and free users not', async () => {
    const free = await signIn(ctx.app, 'free-edit@trialguard.app');
    const freeRes = await ctx.app.inject({
      method: 'PUT',
      url: '/api/trials/x/reminders',
      headers: { cookie: free.cookie },
      payload: { reminders: [{ remind_at: inDays(1), channel: 'push' }] },
    });
    expect(freeRes.statusCode).toBe(402);
    expect(freeRes.json().code).toBe('PREMIUM_REQUIRED');

    const premium = await signIn(ctx.app, 'premium-edit@trialguard.app');
    await grantPremium(ctx.app, premium.cookie);
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: premium.cookie },
      payload: { service_name: 'Dropbox', trial_end_at: inDays(9) },
    });
    const trialId = created.json().trial.id;

    const res = await ctx.app.inject({
      method: 'PUT',
      url: `/api/trials/${trialId}/reminders`,
      headers: { cookie: premium.cookie },
      payload: {
        reminders: [
          { remind_at: inDays(8), channel: 'push' },
          { remind_at: inDays(9), channel: 'email' },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const reminders = res.json().reminders as { channel: string }[];
    expect(reminders).toHaveLength(2);
    expect(reminders.map((r) => r.channel).sort()).toEqual(['email', 'push']);
  });
});
