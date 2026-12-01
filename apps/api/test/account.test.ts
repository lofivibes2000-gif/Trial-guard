import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, inDays, signIn } from './helpers.js';

describe('account export and deletion', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('downloads a CSV of the trials', async () => {
    const user = await signIn(ctx.app, 'csv@trialguard.app');
    await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Netflix', trial_end_at: inDays(4), charge_amount: 15.49, currency: 'USD' },
    });

    const res = await ctx.app.inject({
      method: 'GET',
      url: '/api/account/export.csv',
      headers: { cookie: user.cookie },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('attachment');
    expect(res.body).toContain('Service,Trial ends (UTC)');
    expect(res.body).toContain('Netflix');
    expect(res.body).toContain('15.49');
  });

  it('deletes the account and every row that belongs to it', async () => {
    const user = await signIn(ctx.app, 'delete@trialguard.app');
    await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Hulu', trial_end_at: inDays(4) },
    });

    const before = await ctx.db.query<{ count: string }>(
      `select count(*)::text as count from trials where user_id = $1`,
      [user.userId],
    );
    expect(Number(before.rows[0].count)).toBe(1);

    const res = await ctx.app.inject({
      method: 'DELETE',
      url: '/api/account',
      headers: { cookie: user.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().deleted.trials).toBe(1);
    expect(res.json().deleted.users).toBe(0);

    const users = await ctx.db.query<{ count: string }>('select count(*)::text as count from users where id = $1', [
      user.userId,
    ]);
    const trials = await ctx.db.query<{ count: string }>('select count(*)::text as count from trials where user_id = $1', [
      user.userId,
    ]);
    const reminders = await ctx.db.query<{ count: string }>(
      `select count(*)::text as count from reminders r join trials t on t.id = r.trial_id where t.user_id = $1`,
      [user.userId],
    );
    const ingests = await ctx.db.query<{ count: string }>(
      'select count(*)::text as count from email_ingests where user_id = $1',
      [user.userId],
    );

    expect(Number(users.rows[0].count)).toBe(0);
    expect(Number(trials.rows[0].count)).toBe(0);
    expect(Number(reminders.rows[0].count)).toBe(0);
    expect(Number(ingests.rows[0].count)).toBe(0);
  });

  it('signs the user out when the account is deleted', async () => {
    const user = await signIn(ctx.app, 'delete-session@trialguard.app');
    await ctx.app.inject({ method: 'DELETE', url: '/api/account', headers: { cookie: user.cookie } });

    const res = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: user.cookie } });
    expect(res.statusCode).toBe(401);
  });

  it('keeps the settings screen in sync', async () => {
    const user = await signIn(ctx.app, 'settings@trialguard.app');

    const res = await ctx.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie: user.cookie } });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile.email).toBe('settings@trialguard.app');
    expect(res.json().services).toBe(25);
    expect(res.json().profile.forwarding_address).toBe(user.forwardingAddress);
  });

  it('lists all 25 services with cancellation instructions', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(200);
    const services = res.json().services as { service_name: string; url: string | null; steps: string[] }[];
    expect(services).toHaveLength(25);
    expect(services.map((s) => s.service_name)).toContain('Netflix');
    expect(services.every((s) => s.steps.length > 0)).toBe(true);
  });
});
