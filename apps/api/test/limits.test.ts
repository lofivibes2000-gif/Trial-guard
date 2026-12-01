import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, grantPremium, inDays, signIn } from './helpers.js';

describe('free tier limits and premium', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('lets a free account track three active trials', async () => {
    const user = await signIn(ctx.app, 'limit@trialguard.app');
    for (const name of ['Netflix', 'Spotify', 'Adobe']) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/trials',
        headers: { cookie: user.cookie },
        payload: { service_name: name, trial_end_at: inDays(4) },
      });
      expect(res.statusCode).toBe(201);
    }

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    expect(list.json().trials).toHaveLength(3);
  });

  it('triggers the paywall on the fourth active trial', async () => {
    const user = await signIn(ctx.app, 'paywall@trialguard.app');
    for (const name of ['Netflix', 'Spotify', 'Adobe']) {
      await ctx.app.inject({
        method: 'POST',
        url: '/api/trials',
        headers: { cookie: user.cookie },
        payload: { service_name: name, trial_end_at: inDays(4) },
      });
    }

    const fourth = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Hulu', trial_end_at: inDays(4) },
    });

    expect(fourth.statusCode).toBe(402);
    const body = fourth.json();
    expect(body.code).toBe('FREE_TRIAL_LIMIT');
    expect(body.limit).toBe(3);
    expect(body.activeCount).toBe(3);
    expect(body.upgradeUrl).toBe('/paywall');
  });

  it('frees a slot when a trial is cancelled', async () => {
    const user = await signIn(ctx.app, 'slot@trialguard.app');
    const ids: string[] = [];
    for (const name of ['Netflix', 'Spotify', 'Adobe']) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/trials',
        headers: { cookie: user.cookie },
        payload: { service_name: name, trial_end_at: inDays(4) },
      });
      ids.push(res.json().trial.id);
    }

    await ctx.app.inject({
      method: 'POST',
      url: `/api/trials/${ids[0]}/cancel`,
      headers: { cookie: user.cookie },
    });

    const fourth = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Hulu', trial_end_at: inDays(4) },
    });
    expect(fourth.statusCode).toBe(201);
  });

  it('lets premium accounts track unlimited trials', async () => {
    const user = await signIn(ctx.app, 'unlimited@trialguard.app');
    await grantPremium(ctx.app, user.cookie);

    for (const name of ['Netflix', 'Spotify', 'Adobe', 'Hulu', 'Disney+']) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/trials',
        headers: { cookie: user.cookie },
        payload: { service_name: name, trial_end_at: inDays(4) },
      });
      expect(res.statusCode).toBe(201);
    }
  });

  it('blocks premium-only features for free accounts', async () => {
    const user = await signIn(ctx.app, 'features@trialguard.app');

    const emailSource = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials',
      headers: { cookie: user.cookie },
      payload: { service_name: 'Netflix', trial_end_at: inDays(4), source: 'email' },
    });
    expect(emailSource.statusCode).toBe(402);
    expect(emailSource.json().code).toBe('PREMIUM_REQUIRED');

    const calendar = await ctx.app.inject({
      method: 'GET',
      url: '/api/trials/calendar.ics',
      headers: { cookie: user.cookie },
    });
    expect(calendar.statusCode).toBe(402);
  });

  it('buys and restores premium in mock mode', async () => {
    const user = await signIn(ctx.app, 'premium@trialguard.app');

    const status = await ctx.app.inject({ method: 'GET', url: '/api/subscriptions', headers: { cookie: user.cookie } });
    expect(status.json().premium).toBe(false);
    expect(status.json().products).toHaveLength(2);

    const purchase = await ctx.app.inject({
      method: 'POST',
      url: '/api/subscriptions/purchase',
      headers: { cookie: user.cookie },
      payload: { plan: 'monthly' },
    });
    expect(purchase.statusCode).toBe(200);
    expect(purchase.json().premium).toBe(true);
    expect(purchase.json().plan).toBe('monthly');

    const me = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: user.cookie } });
    expect(me.json().user.premium_status).toBe('premium');

    const restore = await ctx.app.inject({
      method: 'POST',
      url: '/api/subscriptions/restore',
      headers: { cookie: user.cookie },
    });
    expect(restore.statusCode).toBe(200);
    expect(restore.json().premium).toBe(true);
  });
});
