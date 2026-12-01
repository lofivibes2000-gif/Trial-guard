import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, inDays, signIn } from './helpers.js';

describe('cancellation', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('cancels every future reminder for the trial', async () => {
    const user = await signIn(ctx.app, 'cancel@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Netflix', trial_end_at: inDays(6) },
    });
    const trial = created.json().trial;
    expect(trial.reminders.length).toBe(5);

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${trial.id}/cancel`,
      headers: { cookie: user.cookie },
    });

    expect(res.statusCode).toBe(200);
    const cancelled = res.json().trial;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.reminders.every((r: { status: string }) => r.status === 'cancelled')).toBe(true);

    const pending = await ctx.db.query<{ count: string }>(
      `select count(*)::text as count from reminders where trial_id = $1 and status = 'pending'`,
      [trial.id],
    );
    expect(Number(pending.rows[0].count)).toBe(0);
  });

  it('returns the cancellation instructions for the service', async () => {
    const user = await signIn(ctx.app, 'instructions@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Spotify', trial_end_at: inDays(6) },
    });
    const trialId = created.json().trial.id;

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${trialId}/cancel`,
      headers: { cookie: user.cookie },
    });

    const instructions = res.json().trial.instructions;
    expect(instructions.service_name).toBe('Spotify');
    expect(instructions.url).toContain('spotify.com');
    expect(instructions.phone).toBeTruthy();
    expect(instructions.steps.length).toBeGreaterThan(0);
  });

  it('archives the trial so it leaves the active list', async () => {
    const user = await signIn(ctx.app, 'archive@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Calm', trial_end_at: inDays(6) },
    });
    const trialId = created.json().trial.id;

    await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${trialId}/cancel`,
      headers: { cookie: user.cookie },
    });

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    const trial = list.json().trials.find((t: { id: string }) => t.id === trialId);
    expect(trial.status).toBe('cancelled');
  });

  it('records the answer to the "did I get charged?" check', async () => {
    const user = await signIn(ctx.app, 'charged@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'HBO Max', trial_end_at: inDays(6) },
    });
    const trialId = created.json().trial.id;

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${trialId}/charge-report`,
      headers: { cookie: user.cookie },
      payload: { charged: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().trial.status).toBe('charged');
  });

  it('refuses to cancel a trial that belongs to somebody else', async () => {
    const a = await signIn(ctx.app, 'owner@trialguard.app');
    const b = await signIn(ctx.app, 'stranger@trialguard.app');
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: a.cookie },
      payload: { service_name: 'Canva', trial_end_at: inDays(6) },
    });
    const trialId = created.json().trial.id;

    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${trialId}/cancel`,
      headers: { cookie: b.cookie },
    });
    expect(res.statusCode).toBe(404);

    const still = await ctx.app.inject({ method: 'GET', url: `/api/trials/${trialId}`, headers: { cookie: a.cookie } });
    expect(still.json().trial.status).toBe('active');
  });
});
