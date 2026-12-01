import type { ApiErrorCode } from '@trialguard/shared';

/** Error type that the API error handler turns into a JSON error body. */
export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly extra: Record<string, unknown>;

  constructor(statusCode: number, code: ApiErrorCode, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.extra = extra;
  }

  static unauthorized(message = 'Sign in required.'): ApiError {
    return new ApiError(401, 'UNAUTHORIZED', message);
  }

  static notFound(message = 'Not found.'): ApiError {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static validation(message: string, extra: Record<string, unknown> = {}): ApiError {
    return new ApiError(400, 'VALIDATION_ERROR', message, extra);
  }

  /** The free tier ran out of active trials — the web app shows the paywall. */
  static freeTrialLimit(limit: number, activeCount: number): ApiError {
    return new ApiError(402, 'FREE_TRIAL_LIMIT', 'Free accounts can track 3 active trials at a time.', {
      limit,
      activeCount,
      upgradeUrl: '/paywall',
    });
  }

  /** A premium-only feature was used on a free account. */
  static premiumRequired(feature: string): ApiError {
    return new ApiError(402, 'PREMIUM_REQUIRED', `This feature requires TrialGuard Premium: ${feature}.`, {
      feature,
      upgradeUrl: '/paywall',
    });
  }
}
