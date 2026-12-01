import { createInMemoryDb, runMigrations, seedCancellationInstructions, type Db } from '@trialguard/db';
import type { FastifyInstance } from 'fastify';
import { loadEnv, type AppEnv } from '../src/env.js';
import { buildServer } from '../src/server.js';

export interface TestContext {
  app: FastifyInstance;
  db: Db;
  env: AppEnv;
}

export async function createTestContext(): Promise<TestContext> {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_DRIVER: 'pglite',
    INBOUND_EMAIL_PROVIDER: 'mock',
    INBOUND_EMAIL_SECRET: 'test-inbound-secret',
    MAIL_PROVIDER: 'mock',
    PUSH_PROVIDER: 'mock',
    IAP_PROVIDER: 'mock',
    CRON_SECRET: 'test-cron-secret',
    AUTH_SECRET: 'test-auth-secret',
    WEB_ORIGINS: 'http://localhost:3000',
    API_BASE_URL: 'http://localhost:4000',
  } as NodeJS.ProcessEnv);

  const db = await createInMemoryDb(env.database.appRole);
  await runMigrations(db);
  await seedCancellationInstructions(db);

  const { app } = await buildServer({ env, db, logger: false, migrate: false, seed: false });
  await app.ready();

  return { app, db, env };
}

export interface SignedInUser {
  cookie: string;
  userId: string;
  email: string;
  forwardingAddress: string;
}

/** Signs a user in through the magic-link flow and returns the session cookie. */
export async function signIn(app: FastifyInstance, email = 'user@trialguard.app'): Promise<SignedInUser> {
  const magic = await app.inject({
    method: 'POST',
    url: '/api/auth/magic-link',
    payload: { email },
  });
  if (magic.statusCode !== 202) {
    throw new Error(`magic-link failed: ${magic.statusCode} ${magic.body}`);
  }
  const { dev_magic_link } = magic.json() as { dev_magic_link?: string };
  const token = new URL(dev_magic_link ?? '').searchParams.get('token');
  if (!token) throw new Error('no magic-link token returned');

  const verify = await app.inject({
    method: 'POST',
    url: '/api/auth/verify',
    payload: { token },
  });
  if (verify.statusCode !== 200) {
    throw new Error(`verify failed: ${verify.statusCode} ${verify.body}`);
  }
  const setCookie = verify.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie);
  const cookie = raw.split(';')[0];

  const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
  const user = me.json() as { user: { id: string; email: string; forwarding_address: string } };

  return {
    cookie,
    userId: user.user.id,
    email: user.user.email,
    forwardingAddress: user.user.forwarding_address,
  };
}

/** Grants Premium the same way the (mock) IAP flow does. */
export async function grantPremium(app: FastifyInstance, cookie: string): Promise<void> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/subscriptions/purchase',
    headers: { cookie },
    payload: { plan: 'yearly' },
  });
  if (res.statusCode !== 200) {
    throw new Error(`purchase failed: ${res.statusCode} ${res.body}`);
  }
}

/** A timestamp `days` from now, as an ISO string. */
export function inDays(days: number, hours = 0): string {
  const d = new Date(Date.now() + days * 86_400_000 + hours * 3_600_000);
  d.setSeconds(0, 0);
  return d.toISOString();
}
