import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';

interface AddressWindow {
  count: number;
  resetAt: number;
}

const addressWindows = new Map<string, AddressWindow>();

function allowAddress(address: string, max: number, windowMs: number): boolean {
  const key = address.trim().toLowerCase();
  const now = Date.now();
  const current = addressWindows.get(key);
  if (!current || current.resetAt <= now) {
    addressWindows.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= max) return false;
  current.count += 1;
  return true;
}

export async function registerWebhookRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const handler = async (request: { headers: Record<string, unknown>; body?: unknown; rawBody?: string }, reply: {
    status: (code: number) => { send: (body: unknown) => unknown };
    send: (body: unknown) => unknown;
  }) => {
    const headers = Object.fromEntries(
      Object.entries(request.headers ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : (v as string | undefined)]),
    ) as Record<string, string | undefined>;

    const rawBody = request.rawBody ?? JSON.stringify(request.body ?? {});

    // 1. Verify the provider's signature.
    const verification = ctx.inbound.verify(headers, rawBody);
    if (!verification.ok) {
      throw new ApiError(verification.status, 'BAD_SIGNATURE', verification.reason ?? 'Invalid signature.');
    }

    // 2. Parse the message.
    const email = ctx.inbound.parse(headers, rawBody, headers['content-type']);

    // 3. Per-address rate limit on top of the global one.
    if (
      !allowAddress(
        email.to,
        ctx.env.inboundEmail.rateLimitPerAddressPerHour,
        3_600_000,
      )
    ) {
      throw new ApiError(429, 'RATE_LIMITED', 'Too many emails forwarded for this address.');
    }

    // 4. Match the forwarding address, parse, create the trial.
    const result = await ctx.ingestion.ingest(email);

    return reply.status(200).send({
      ok: true,
      status: result.status,
      confidence: result.confidence,
      trial_id: result.trial?.id ?? null,
      reason: result.reason ?? null,
    });
  };

  const rateLimit = {
    config: {
      rateLimit: {
        max: ctx.env.inboundEmail.rateLimitPerMinute,
        timeWindow: '1 minute',
      },
    },
  };

  app.post('/webhooks/inbound-email', rateLimit, handler);
  app.post('/api/webhooks/inbound-email', rateLimit, handler);
}
