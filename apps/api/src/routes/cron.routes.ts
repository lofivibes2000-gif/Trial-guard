import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';

export async function registerCronRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /**
   * Dispatch job — scheduled every 5 minutes (see LAUNCH_CHECKLIST.md).
   * Protected by a shared secret so it cannot be triggered by anyone.
   */
  app.post('/internal/cron/dispatch-reminders', async (request, reply) => {
    const secret = request.headers['x-cron-secret'];
    if (secret !== ctx.env.cron.secret) {
      throw ApiError.unauthorized('Invalid cron secret.');
    }
    const result = await ctx.reminders.dispatchDue();
    return { ok: true, ...result };
  });
}
