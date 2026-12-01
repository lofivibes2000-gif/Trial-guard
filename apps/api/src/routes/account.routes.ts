import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';
import { parseBody, requireUser } from './helpers.js';

const settingsBody = z.object({
  email_reminders_enabled: z.boolean().optional(),
  reminder_schedule: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().optional(),
        offsetMinutes: z.number().int().min(-60 * 24 * 365).max(60 * 24 * 365),
        channel: z.enum(['push', 'email']),
        enabled: z.boolean(),
      }),
    )
    .max(20)
    .optional(),
});

export async function registerAccountRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Everything the settings screen shows. */
  app.get('/api/settings', async (request, reply) => {
    const user = requireUser(request);
    const [record, subscription, services] = await Promise.all([
      ctx.users.findById(user.id),
      ctx.subscriptions.status(user.id),
      ctx.instructions.listAll(),
    ]);

    return {
      profile: {
        id: record?.id ?? user.id,
        email: record?.email ?? user.email,
        forwarding_address: record?.forwarding_address ?? user.forwarding_address,
        premium_status: record?.premium_status ?? user.premium_status,
        created_at: record?.created_at ?? null,
      },
      notifications: {
        email_reminders_enabled: record?.email_reminders_enabled ?? true,
        reminder_schedule: record?.reminder_schedule ?? [],
        push_provider: ctx.env.push.provider,
      },
      subscription,
      services: services.length,
      forwarding_domain: ctx.env.inboundEmail.domain,
    };
  });

  app.patch('/api/settings', async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(settingsBody, request.body ?? {});
    const updated = await ctx.users.updateReminderPreferences(user.id, body);
    return {
      ok: true,
      email_reminders_enabled: updated?.email_reminders_enabled ?? true,
      reminder_schedule: updated?.reminder_schedule ?? [],
    };
  });

  /** CSV export of every trial on the account. */
  app.get('/api/account/export.csv', async (request, reply) => {
    const user = requireUser(request);
    const csv = await ctx.account.exportCsv(user.id);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', 'attachment; filename="trialguard-trials.csv"');
    return csv;
  });

  /** Hard-deletes the account and all of its data. */
  app.delete('/api/account', async (request, reply) => {
    const user = requireUser(request);
    const report = await ctx.account.deleteAccount(user.id);
    reply.clearCookie('tg_session', { path: '/' });
    return { ok: true, deleted: report };
  });
}
