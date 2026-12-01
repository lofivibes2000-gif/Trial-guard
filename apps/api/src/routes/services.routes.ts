import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';

export async function registerServiceRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** The 25 services TrialGuard ships cancellation instructions for. */
  app.get('/api/services', async (request, reply) => {
    const services = await ctx.instructions.listAll();
    return { services };
  });
}
