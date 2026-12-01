import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';
import type { SessionUser } from '@trialguard/shared';

export const SESSION_COOKIE = 'tg_session';

/** Throws when the request has no valid session. */
export function requireUser(request: FastifyRequest): SessionUser {
  const user = request.sessionUser;
  if (!user) throw ApiError.unauthorized();
  return user;
}

export function isPremium(user: SessionUser): boolean {
  return user.premium_status === 'premium';
}

/** The reminder schedule that applies to a user's trials right now. */
export async function scheduleFor(ctx: AppContext, user: SessionUser) {
  const [schedule, record] = await Promise.all([
    ctx.users.effectiveSchedule(user.id),
    ctx.users.findById(user.id),
  ]);
  return { schedule, emailRemindersEnabled: record?.email_reminders_enabled ?? true };
}

/** Consistent 400 responses for zod validation failures. */
export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw ApiError.validation('Some fields need another look.', {
      issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  return result.data;
}

export function sendError(reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof ApiError) {
    return reply.status(error.statusCode).send({
      error: error.code.toLowerCase(),
      code: error.code,
      message: error.message,
      ...error.extra,
    });
  }
  throw error;
}
