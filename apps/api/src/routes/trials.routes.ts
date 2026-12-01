import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';
import { isPremium, parseBody, requireUser, scheduleFor } from './helpers.js';

const isoDate = z
  .string()
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Use a valid date and time.');

const createTrialBody = z.object({
  service_name: z.string().trim().min(1, 'Which service is this trial for?').max(120),
  trial_end_at: isoDate,
  charge_amount: z.number().nonnegative().max(1_000_000).nullable().optional(),
  currency: z.string().trim().length(3).nullable().optional(),
  cancellation_url: z
    .string()
    .trim()
    .regex(/^https?:\/\/\S+$/i, 'Use a full http(s) link.')
    .nullable()
    .optional(),
  cancellation_phone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  source: z.enum(['manual', 'email', 'paste']).optional(),
});

const updateTrialBody = z.object({
  service_name: z.string().trim().min(1).max(120).optional(),
  trial_end_at: isoDate.optional(),
  charge_amount: z.number().nonnegative().max(1_000_000).nullable().optional(),
  currency: z.string().trim().length(3).nullable().optional(),
  cancellation_url: z
    .string()
    .trim()
    .regex(/^https?:\/\/\S+$/i, 'Use a full http(s) link.')
    .nullable()
    .optional(),
  cancellation_phone: z.string().trim().max(40).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  status: z.enum(['active', 'cancelled', 'charged']).optional(),
});

const reminderBody = z.object({
  reminders: z
    .array(
      z.object({
        remind_at: isoDate,
        channel: z.enum(['push', 'email']),
      }),
    )
    .max(20),
});

const pasteBody = z.object({
  text: z.string().min(10, 'Paste the trial email text.').max(20_000),
});

const chargeReportBody = z.object({
  charged: z.boolean(),
});

export async function registerTrialRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Every trial for the signed-in user, sorted by urgency. */
  app.get('/api/trials', async (request, reply) => {
    const user = requireUser(request);
    const trials = await ctx.trials.list(user.id);
    return { trials };
  });

  /** Manual add — under 20 seconds. */
  app.post('/api/trials', async (request, reply) => {
    const user = requireUser(request);
    const body = parseBody(createTrialBody, request.body ?? {});
    const premium = isPremium(user);
    const { schedule, emailRemindersEnabled } = await scheduleFor(ctx, user);

    if (body.source === 'email' && !premium) {
      throw ApiError.premiumRequired('email_forwarding');
    }

    const trial = await ctx.trials.create(
      user.id,
      {
        service_name: body.service_name,
        trial_end_at: body.trial_end_at,
        charge_amount: body.charge_amount ?? null,
        currency: body.currency ?? null,
        cancellation_url: body.cancellation_url ?? null,
        cancellation_phone: body.cancellation_phone ?? null,
        notes: body.notes ?? null,
        source: body.source ?? 'manual',
      },
      { premium, autoActivate: true, schedule, emailRemindersEnabled },
    );

    return reply.status(201).send({ trial });
  });

  /** Paste the text of a trial email — the fallback when forwarding is off. */
  app.post('/api/trials/paste', async (request, reply) => {
    const user = requireUser(request);
    const { text } = parseBody(pasteBody, request.body ?? {});
    const premium = isPremium(user);
    const { schedule, emailRemindersEnabled } = await scheduleFor(ctx, user);

    const { parseTrialEmail, needsReview } = await import('@trialguard/shared');
    const parsed = parseTrialEmail({ body: text });
    const review = needsReview(parsed);

    const trial = await ctx.trials.create(
      user.id,
      {
        service_name: parsed.service_name ?? 'Unknown service',
        trial_end_at: parsed.trial_end_at ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
        charge_amount: parsed.charge_amount,
        currency: parsed.currency,
        cancellation_url: parsed.cancellation_url,
        notes: parsed.snippet || null,
        source: 'paste',
      },
      { premium, autoActivate: !review, schedule, emailRemindersEnabled },
    );

    return reply.status(201).send({
      trial,
      confidence: parsed.confidence,
      needs_review: review,
      signals: parsed.signals,
    });
  });

  /** Calendar export — Premium only. */
  app.get('/api/trials/calendar.ics', async (request, reply) => {
    const user = requireUser(request);
    if (!isPremium(user)) throw ApiError.premiumRequired('calendar_export');

    const trials = await ctx.trials.list(user.id);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TrialGuard//TrialGuard//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];

    for (const trial of trials) {
      if (trial.status === 'cancelled') continue;
      const end = new Date(trial.trial_end_at);
      const start = new Date(end.getTime() - 30 * 60_000);
      lines.push(
        'BEGIN:VEVENT',
        `UID:${trial.id}@trialguard.app`,
        `DTSTAMP:${formatIcs(new Date())}`,
        `DTSTART:${formatIcs(start)}`,
        `DTEND:${formatIcs(end)}`,
        `SUMMARY:${trial.service_name} trial ends`,
        `DESCRIPTION:TrialGuard trial for ${trial.service_name}. Cancel before the charge.`,
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');

    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('Content-Disposition', 'attachment; filename="trialguard-trials.ics"');
    return lines.join('\r\n');
  });

  app.get('/api/trials/:id', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const trial = await ctx.trials.get(user.id, id);
    if (!trial) throw ApiError.notFound('Trial not found.');
    return { trial };
  });

  app.patch('/api/trials/:id', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const body = parseBody(updateTrialBody, request.body ?? {});
    const { schedule, emailRemindersEnabled } = await scheduleFor(ctx, user);

    const trial = await ctx.trials.update(user.id, id, body, {
      premium: isPremium(user),
      schedule,
      emailRemindersEnabled,
    });
    return { trial };
  });

  /** "Mark as cancelled" — stops every future reminder for this trial. */
  app.post('/api/trials/:id/cancel', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const trial = await ctx.trials.markCancelled(user.id, id);
    return { trial };
  });

  /** The post-charge check: did the charge actually go through? */
  app.post('/api/trials/:id/charge-report', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const { charged } = parseBody(chargeReportBody, request.body ?? {});
    const trial = await ctx.trials.reportCharge(user.id, id, charged);
    return { trial };
  });

  /** Custom reminder times — Premium only. */
  app.put('/api/trials/:id/reminders', async (request, reply) => {
    const user = requireUser(request);
    const { id } = request.params as { id: string };
    const { reminders } = parseBody(reminderBody, request.body ?? {});
    if (!isPremium(user)) throw ApiError.premiumRequired('custom_reminders');

    const existing = await ctx.trials.get(user.id, id);
    if (!existing) throw ApiError.notFound('Trial not found.');

    const rows = await ctx.reminders.replaceForTrial(user.id, id, reminders);
    return {
      reminders: rows.map((r: { id: string; trial_id: string; remind_at: Date | string; channel: string; sent_at: Date | string | null; status: string }) => ({
        ...r,
        remind_at: new Date(r.remind_at).toISOString(),
        sent_at: r.sent_at ? new Date(r.sent_at).toISOString() : null,
      })),
    };
  });
}

function formatIcs(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}
