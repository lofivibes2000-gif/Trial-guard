import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { parseBody, requireUser } from './helpers.js';

const adEventBody = z.object({
  placement: z.string().min(1).max(60),
  event_type: z.enum(['impression', 'click', 'dismissed']),
});

export async function registerAdRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Ad impressions/clicks are recorded for free accounts. */
  app.post('/api/ads/events', async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(adEventBody, request.body ?? {});
    await ctx.db.asUser(user.id, async (tx) => {
      await tx.query('insert into ad_events (user_id, placement, event_type) values ($1, $2, $3)', [
        user.id,
        body.placement,
        body.event_type,
      ]);
    });
    return { ok: true };
  });
}
