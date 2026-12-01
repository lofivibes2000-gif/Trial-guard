import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { createDb, resolveDataDir, runMigrations, seedCancellationInstructions, type Db } from '@trialguard/db';
import type { SessionUser } from '@trialguard/shared';
import { loadEnv, type AppEnv } from './env.js';
import { createContext, registerApp, type AppContext } from './context.js';
import { ApiError } from './lib/errors.js';
import { SESSION_COOKIE } from './routes/helpers.js';

export interface BuildServerOptions {
  env?: AppEnv;
  db?: Db;
  /** Disables request logging (used by the test-suite). */
  logger?: boolean;
  /** Applies pending migrations on boot. */
  migrate?: boolean;
  /** Seeds the 25 cancellation instruction sets on boot. */
  seed?: boolean;
}

export interface BuiltServer {
  app: FastifyInstance;
  ctx: AppContext;
  db: Db;
}

export async function buildServer(options: BuildServerOptions = {}): Promise<BuiltServer> {
  const env = options.env ?? loadEnv();
  const db =
    options.db ??
    (await createDb({
      driver: env.database.driver,
      databaseUrl: env.database.url ?? undefined,
      dataDir: env.database.url ? undefined : resolveDataDir(env.database.dataDir),
      appRole: env.database.appRole,
    }));

  if (options.migrate !== false) {
    await runMigrations(db);
  }
  if (options.seed !== false) {
    await seedCancellationInstructions(db);
  }

  const ctx = createContext(env, db);

  const app = Fastify({
    logger: options.logger ?? env.nodeEnv !== 'test',
    trustProxy: true,
    bodyLimit: 1_000_000,
  });

  // Keep the raw body around — inbound email signatures are computed over it.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    (request as { rawBody?: string }).rawBody = body as string;
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (request, body, done) => {
    (request as { rawBody?: string }).rawBody = body as string;
    try {
      done(null, Object.fromEntries(new URLSearchParams(body as string).entries()));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.addContentTypeParser('multipart/form-data', { parseAs: 'string' }, (request, body, done) => {
    (request as { rawBody?: string }).rawBody = body as string;
    done(null, {});
  });

  await app.register(cookie, { secret: env.auth.secret });

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (env.webOrigins.includes(origin)) return cb(null, true);
      // Same-origin calls and local tooling are allowed.
      if (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) return cb(null, true);
      cb(new Error('Origin not allowed'), false);
    },
    credentials: true,
  });

  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    allowList: ['127.0.0.1'],
  });

  app.decorateRequest('sessionUser', {
    getter(this: FastifyRequest) {
      return (this as unknown as { __sessionUser?: SessionUser | null }).__sessionUser ?? null;
    },
    setter(this: FastifyRequest, value: SessionUser | null) {
      (this as unknown as { __sessionUser?: SessionUser | null }).__sessionUser = value;
    },
  });

  app.addHook('onRequest', async (request) => {
    const token = request.cookies?.[SESSION_COOKIE];
    if (!token) return;
    const user = await ctx.users.getUserBySession(token);
    if (!user) return;
    request.sessionUser = {
      id: user.id,
      email: user.email,
      premium_status: user.premium_status,
      forwarding_address: user.forwarding_address,
    };
  });

  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof ApiError) {
      return reply.status(error.statusCode).send({
        error: error.code.toLowerCase(),
        code: error.code,
        message: error.message,
        ...error.extra,
      });
    }
    const err = error as { statusCode?: number; message?: string };
    const status = err.statusCode;
    if (status === 429) {
      return reply.status(429).send({
        error: 'rate_limited',
        code: 'RATE_LIMITED',
        message: 'Too many requests — slow down for a moment.',
      });
    }
    if (status === 400) {
      return reply.status(400).send({
        error: 'validation_error',
        code: 'VALIDATION_ERROR',
        message: err.message ?? 'That request did not look right.',
      });
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send({
      error: 'internal_error',
      code: 'INTERNAL',
      message: 'Something went wrong on our side.',
    });
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({
      error: 'not_found',
      code: 'NOT_FOUND',
      message: `No route for ${request.method} ${request.url}.`,
    }),
  );

  await registerApp(app, ctx);

  return { app, ctx, db };
}
