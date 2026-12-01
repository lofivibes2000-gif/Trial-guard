import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { parseBody, requireUser } from './helpers.js';

const purchaseBody = z.object({
  plan: z.enum(['monthly', 'yearly']),
  purchase_token: z.string().optional(),
});

export async function registerSubscriptionRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/subscriptions', async (request, reply) => {
    const user = requireUser(request);
    const status = await ctx.subscriptions.status(user.id);
    return status;
  });

  /** Buy Premium — runs through the IAP adapter (mock mode by default). */
  app.post('/api/subscriptions/purchase', async (request, reply) => {
    const user = requireUser(request);
    const { plan, purchase_token } = parseBody(purchaseBody, request.body ?? {});
    const result = await ctx.subscriptions.purchase(user.id, plan, purchase_token);
    return result.ok ? reply.status(200).send(result) : reply.status(402).send({ ...result, ok: false });
  });

  /** Restore a previous purchase. */
  app.post('/api/subscriptions/restore', async (request, reply) => {
    const user = requireUser(request);
    const result = await ctx.subscriptions.restore(user.id);
    return result.ok ? reply.status(200).send(result) : reply.status(404).send({ ...result, ok: false });
  });
}
