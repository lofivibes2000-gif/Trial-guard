import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, inDays, signIn } from './helpers.js';

describe('trial creation', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('signs a new user up with a magic link and no password', async () => {
    const user = await signIn(ctx.app, 'newcomer@trialguard.app');
    expect(user.userId).toBeTruthy();
    expect(user.forwardingAddress).toMatch(/^u_[a-z0-9]+@inbox\.trialguard\.app$/);

    const me = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: user.cookie } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('newcomer@trialguard.app');
  });

  it('creates a trial and shows it on the dashboard', async () => {
    const user = await signIn(ctx.app, 'adder@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: {
        service_name: 'Netflix',
        trial_end_at: inDays(5),
        charge_amount: 15.49,
        currency: 'USD',
      },
    });

    expect(created.statusCode).toBe(201);
    const trial = created.json().trial;
    expect(trial.service_name).toBe('Netflix');
    expect(trial.status).toBe('active');
    expect(trial.source).toBe('manual');
    expect(trial.charge_amount).toBeCloseTo(15.49);
    expect(trial.reminders.length).toBeGreaterThan(0);

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    expect(list.statusCode).toBe(200);
    expect(list.json().trials).toHaveLength(1);
  });

  it('rejects a trial without a service name or end date', async () => {
    const user = await signIn(ctx.app, 'invalid@trialguard.app');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: '', trial_end_at: 'not-a-date' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('VALIDATION_ERROR');
  });

  it('requires a session for the dashboard', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/api/trials' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('UNAUTHORIZED');
  });

  it('never shows one user the trials of another', async () => {
    const a = await signIn(ctx.app, 'a@trialguard.app');
    const b = await signIn(ctx.app, 'b@trialguard.app');

    await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: a.cookie },
      payload: { service_name: 'Spotify', trial_end_at: inDays(3) },
    });

    const listB = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: b.cookie } });
    expect(listB.json().trials).toHaveLength(0);

    // Direct id access is refused as well.
    const listA = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: a.cookie } });
    const id = listA.json().trials[0].id;
    const cross = await ctx.app.inject({ method: 'GET', url: `/api/trials/${id}`, headers: { cookie: b.cookie } });
    expect(cross.statusCode).toBe(404);
  });

  it('sorts active trials by urgency', async () => {
    const user = await signIn(ctx.app, 'sorted@trialguard.app');
    for (const [name, days] of [
      ['Far Away', 20],
      ['Soon', 1],
      ['Middle', 7],
    ] as const) {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/trials',
        headers: { cookie: user.cookie },
        payload: { service_name: name, trial_end_at: inDays(days) },
      });
    }

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    const names = list.json().trials.map((t: { service_name: string }) => t.service_name);
    expect(names).toEqual(['Soon', 'Middle', 'Far Away']);
  });
});
