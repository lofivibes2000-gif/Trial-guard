import type { SessionUser } from '@trialguard/shared';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in user, resolved from the session cookie. */
    sessionUser: SessionUser | null;
    /** The raw request body — needed for HMAC signature verification. */
    rawBody?: string;
  }
}
