import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { requireUser } from './helpers.js';

export async function registerReminderRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Upcoming reminders across every trial of the signed-in user. */
  app.get('/api/reminders', async (request, reply) => {
    const user = requireUser(request);
    const reminders = await ctx.db.asUser(user.id, async (tx) => {
      const res = await tx.query<{
        id: string;
        trial_id: string;
        remind_at: Date | string;
        channel: 'push' | 'email';
        status: string;
        kind: string;
        service_name: string;
      }>(
        `select r.id, r.trial_id, r.remind_at, r.channel, r.status, r.kind, t.service_name
         from reminders r
         join trials t on t.id = r.trial_id
         where t.status = 'active' and r.status = 'pending'
         order by r.remind_at asc`,
      );
      return res.rows;
    });

    return {
      reminders: reminders.map((r) => ({
        id: r.id,
        trial_id: r.trial_id,
        service_name: r.service_name,
        remind_at: new Date(r.remind_at).toISOString(),
        channel: r.channel,
        status: r.status,
        kind: r.kind,
      })),
    };
  });
}
