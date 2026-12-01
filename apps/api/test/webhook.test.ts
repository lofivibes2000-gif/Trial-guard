import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestContext } from './helpers.js';
import { createTestContext, grantPremium, signIn } from './helpers.js';

function sign(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

describe('inbound email webhook', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.app.close();
    await ctx.db.close();
  });

  it('creates a trial from a forwarded email', async () => {
    const user = await signIn(ctx.app, 'forward@trialguard.app');
    await grantPremium(ctx.app, user.cookie);

    const body = JSON.stringify({
      to: user.forwardingAddress,
      from: 'no-reply@netflix.com',
      subject: 'Your Netflix free trial ends soon',
      text: 'Your Netflix trial ends on December 24, 2027 at 11:59 PM. You will be charged $15.49 unless you cancel. Cancel here: https://www.netflix.com/cancelplan',
    });

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trialguard-signature': sign(ctx.env.inboundEmail.secret, body),
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('created');
    expect(res.json().confidence).toBeGreaterThan(0.65);

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    const trial = list.json().trials[0];
    expect(trial.service_name).toBe('Netflix');
    expect(trial.source).toBe('email');
    expect(trial.charge_amount).toBeCloseTo(15.49);
    expect(trial.currency).toBe('USD');
    expect(trial.cancellation_url).toContain('netflix.com');
  });

  it('stores only the extracted fields and a short snippet, never the body', async () => {
    const user = await signIn(ctx.app, 'snippet@trialguard.app');
    await grantPremium(ctx.app, user.cookie);

    const body = JSON.stringify({
      to: user.forwardingAddress,
      from: 'billing@spotify.com',
      subject: 'Your Spotify trial ends on December 24, 2027',
      text: 'Your Spotify Premium trial ends on December 24, 2027. You will be charged $11.99 unless you cancel. Cancel here: https://www.spotify.com/account/subscription/. ' +
        'We are writing to remind you that the premium plan you started will convert to a paid subscription. ' +
        'If you have questions about this plan, our support team is happy to help you manage it. ' +
        'This message was generated automatically — please do not reply directly to this address. ' +
        'MARKER_SENTINEL_TAIL',
    });

    await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trialguard-signature': sign(ctx.env.inboundEmail.secret, body),
      },
      payload: body,
    });

    const ingests = await ctx.db.query<{ extracted_json: { snippet: string }; from_address: string; parse_confidence: string }>(
      'select extracted_json, from_address, parse_confidence from email_ingests order by created_at desc limit 1',
    );
    expect(ingests.rows).toHaveLength(1);
    expect(ingests.rows[0].from_address).toBe('billing@spotify.com');
    expect(Number(ingests.rows[0].parse_confidence)).toBeGreaterThan(0.65);

    const snippet = ingests.rows[0].extracted_json.snippet as string;
    // A short excerpt only — the full body is never persisted.
    expect(snippet.length).toBeLessThanOrEqual(170);
    expect(snippet.length).toBeLessThan(body.length - 200);
    expect(snippet).not.toContain('MARKER_SENTINEL_TAIL');

    // The stored JSON holds the extracted fields, not the raw email.
    const stored = JSON.stringify(ingests.rows[0].extracted_json);
    expect(stored).not.toContain('MARKER_SENTINEL_TAIL');
    expect(stored).toContain('service_name');
  });

  it('flags a low-confidence email for review instead of guessing', async () => {
    const user = await signIn(ctx.app, 'review@trialguard.app');
    await grantPremium(ctx.app, user.cookie);

    const body = JSON.stringify({
      to: user.forwardingAddress,
      from: 'hello@example.com',
      subject: 'Hello there',
      text: 'Thanks for being a customer. We hope you enjoy the service.',
    });

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trialguard-signature': sign(ctx.env.inboundEmail.secret, body),
      },
      payload: body,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('needs_review');

    const list = await ctx.app.inject({ method: 'GET', url: '/api/trials', headers: { cookie: user.cookie } });
    expect(list.json().trials[0].status).toBe('needs_review');
  });

  it('rejects a webhook with a bad signature', async () => {
    const user = await signIn(ctx.app, 'badsig@trialguard.app');
    const body = JSON.stringify({ to: user.forwardingAddress, subject: 'x', text: 'y' });

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: { 'content-type': 'application/json', 'x-trialguard-signature': 'deadbeef' },
      payload: body,
    });

    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('BAD_SIGNATURE');
  });

  it('rejects a webhook without a signature', async () => {
    const body = JSON.stringify({ to: 'u_x@inbox.trialguard.app', subject: 'x', text: 'y' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: { 'content-type': 'application/json' },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
  });

  it('ignores mail for an unknown forwarding address', async () => {
    const body = JSON.stringify({ to: 'u_nobody@inbox.trialguard.app', subject: 'x', text: 'y' });
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/webhooks/inbound-email',
      headers: {
        'content-type': 'application/json',
        'x-trialguard-signature': sign(ctx.env.inboundEmail.secret, body),
      },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('ignored');
  });

  it('parses a pasted email into a trial', async () => {
    const user = await signIn(ctx.app, 'paste@trialguard.app');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/trials/paste',
      headers: { cookie: user.cookie },
      payload: {
        text: 'Your Adobe Creative Cloud trial ends on December 24, 2027. You will be charged $59.99/month. Cancel at https://account.adobe.com/plans',
      },
    });

    expect(res.statusCode).toBe(201);
    const trial = res.json().trial;
    expect(trial.service_name).toBe('Adobe');
    expect(trial.source).toBe('paste');
    expect(trial.charge_amount).toBeCloseTo(59.99);
    expect(res.json().needs_review).toBe(false);
  });
});
