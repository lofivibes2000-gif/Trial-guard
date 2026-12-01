import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { parseBody, requireUser } from './helpers.js';

const subscribeBody = z.object({
  endpoint: z.string().min(8),
  keys: z
    .object({
      p256dh: z.string().optional(),
      auth: z.string().optional(),
    })
    .optional(),
});

export async function registerPushRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Push configuration for the PWA service worker. */
  app.get('/api/push/config', async (request, reply) => ({
    provider: ctx.env.push.provider,
    vapid_public_key: ctx.env.push.vapidPublicKey,
  }));

  app.post('/api/push/subscribe', async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(subscribeBody, request.body ?? {});
    await ctx.db.asUser(user.id, async (tx) => {
      await tx.query(
        `insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, $3, $4)
         on conflict (user_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth`,
        [user.id, body.endpoint, body.keys?.p256dh ?? null, body.keys?.auth ?? null],
      );
    });
    return { ok: true };
  });

  app.delete('/api/push/subscribe', async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(subscribeBody, request.body ?? {});
    await ctx.db.asUser(user.id, async (tx) => {
      await tx.query('delete from push_subscriptions where user_id = $1 and endpoint = $2', [user.id, body.endpoint]);
    });
    return { ok: true };
  });
}
