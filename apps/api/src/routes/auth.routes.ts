import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../lib/errors.js';
import { requireUser, parseBody, SESSION_COOKIE } from './helpers.js';

const magicLinkBody = z.object({
  email: z.string().email('Enter a valid email address.'),
});

const verifyBody = z.object({
  token: z.string().min(10),
});

const googleBody = z.object({
  email: z.string().email().optional(),
  idToken: z.string().optional(),
});

export async function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /**
   * Sends a sign-in link. No passwords, no sign-up form — the account is
   * created on the first successful sign-in.
   */
  app.post('/api/auth/magic-link', async (request, reply) => {
    const { email } = parseBody(magicLinkBody, request.body);
    const { user, token, expiresAt } = await ctx.users.createMagicLink(
      email,
      ctx.env.auth.magicLinkTtlMinutes,
      ctx.env.inboundEmail.domain,
    );

    const link = `${ctx.webAppUrl}/auth/verify?token=${token}`;
    await ctx.mail.send({
      to: user.email,
      subject: 'Your TrialGuard sign-in link',
      text: `Sign in to TrialGuard:\n${link}\n\nThe link expires in ${ctx.env.auth.magicLinkTtlMinutes} minutes. If you did not request it, ignore this email.`,
    });

    return reply.status(202).send({
      ok: true,
      email: user.email,
      expires_at: expiresAt.toISOString(),
      // The mock mail provider has no inbox, so the link is returned locally.
      ...(ctx.env.mail.provider === 'mock' ? { dev_magic_link: link } : {}),
    });
  });

  /** Exchanges a magic-link token for a session cookie. */
  const issueSession = async (token: string) => {
    try {
      return await ctx.users.verifyMagicLink(token, ctx.env.auth.sessionTtlDays);
    } catch (err) {
      throw new ApiError(400, 'VALIDATION_ERROR', (err as Error).message);
    }
  };

  const sessionResponse = (session: Awaited<ReturnType<typeof issueSession>>) => ({
    ok: true,
    user: {
      id: session.user.id,
      email: session.user.email,
      forwarding_address: session.user.forwarding_address,
      premium_status: session.user.premium_status,
    },
    expires_at: session.expiresAt.toISOString(),
  });

  const setSessionCookie = (reply: { setCookie: Function }, session: Awaited<ReturnType<typeof issueSession>>) =>
    (reply as never as { setCookie: (name: string, value: string, opts: object) => void }).setCookie(
      SESSION_COOKIE,
      session.sessionToken,
      {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: ctx.env.isProduction,
        expires: session.expiresAt,
      },
    );

  app.post('/api/auth/verify', async (request, reply) => {
    const { token } = parseBody(verifyBody, request.body ?? {});
    const session = await issueSession(token);
    setSessionCookie(reply, session);
    return sessionResponse(session);
  });

  app.get('/api/auth/verify', async (request, reply) => {
    const { token } = parseBody(verifyBody, request.query ?? {});
    const session = await issueSession(token);
    setSessionCookie(reply, session);
    return sessionResponse(session);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE];
    if (token) await ctx.users.revokeSession(token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  /** The signed-in user plus everything the settings screen needs. */
  app.get('/api/auth/me', async (request, reply) => {
    const user = requireUser(request);
    const [record, subscription] = await Promise.all([
      ctx.users.findById(user.id),
      ctx.subscriptions.status(user.id),
    ]);
    return {
      user: {
        id: record?.id ?? user.id,
        email: record?.email ?? user.email,
        forwarding_address: record?.forwarding_address ?? user.forwarding_address,
        premium_status: record?.premium_status ?? user.premium_status,
        created_at: record?.created_at ?? null,
        email_reminders_enabled: record?.email_reminders_enabled ?? true,
        reminder_schedule: record?.reminder_schedule ?? [],
      },
      subscription,
    };
  });

  /**
   * Google sign-in — behind ENABLE_GOOGLE_SIGNIN. Without Supabase
   * credentials the endpoint is disabled so no half-working path exists.
   */
  app.post('/api/auth/google', async (request, reply) => {
    if (!ctx.env.auth.enableGoogleSignin) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Google sign-in is disabled for this deployment.');
    }
    const body = parseBody(googleBody, request.body ?? {});

    if (ctx.env.supabase.url && ctx.env.supabase.anonKey) {
      const { createClient } = await import('@supabase/supabase-js');
      const client = createClient(ctx.env.supabase.url, ctx.env.supabase.anonKey);
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${ctx.webAppUrl}/auth/callback` },
      });
      if (error) throw new ApiError(400, 'VALIDATION_ERROR', error.message);
      return { ok: true, provider: 'google', url: data.url };
    }

    // Local/mock mode: sign in the supplied address (development only).
    if (!ctx.env.isProduction && body.email) {
      const user = await ctx.users.findOrCreateByEmail(body.email, ctx.env.inboundEmail.domain);
      const sessionToken = await ctx.users.createSession(user.id, ctx.env.auth.sessionTtlDays);
      reply.setCookie(SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: ctx.env.isProduction,
        expires: new Date(Date.now() + ctx.env.auth.sessionTtlDays * 86_400_000),
      });
      return { ok: true, provider: 'mock-google', user: { id: user.id, email: user.email } };
    }

    throw new ApiError(400, 'VALIDATION_ERROR', 'Google sign-in needs Supabase credentials.');
  });
}
