/** Core domain types shared by the API and the web app. */

export type TrialStatus = 'active' | 'needs_review' | 'cancelled' | 'charged';
export type TrialSource = 'manual' | 'email' | 'paste';
export type ReminderChannel = 'push' | 'email';
export type ReminderStatus = 'pending' | 'sent' | 'cancelled' | 'failed';
export type PremiumStatus = 'free' | 'premium' | 'cancelled';
export type Plan = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'refunded';

export interface User {
  id: string;
  email: string;
  forwarding_address: string;
  premium_status: PremiumStatus;
  created_at: string;
  deleted_at: string | null;
  /** Additive column: whether the user opted into email reminders. */
  email_reminders_enabled: boolean;
  /** Additive column: the user's customized default reminder schedule. */
  reminder_schedule: ReminderSpec[];
}

export interface Trial {
  id: string;
  user_id: string;
  service_name: string;
  trial_end_at: string;
  charge_amount: number | null;
  currency: string | null;
  cancellation_url: string | null;
  cancellation_phone: string | null;
  notes: string | null;
  status: TrialStatus;
  source: TrialSource;
  created_at: string;
  updated_at: string;
}

export interface Reminder {
  id: string;
  trial_id: string;
  remind_at: string;
  channel: ReminderChannel;
  sent_at: string | null;
  status: ReminderStatus;
}

export interface CancellationInstructions {
  service_name: string;
  url: string | null;
  phone: string | null;
  steps: string[];
  last_verified_at: string | null;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan: Plan;
  provider: string;
  expires_at: string | null;
  status: SubscriptionStatus;
}

/** A single reminder rule: an offset (in minutes) relative to the trial end. */
export interface ReminderSpec {
  key: string;
  label?: string;
  offsetMinutes: number;
  channel: ReminderChannel;
  enabled: boolean;
}

/** Fields extracted from a forwarded (or pasted) trial email. */
export interface ParsedTrial {
  service_name: string | null;
  trial_end_at: string | null;
  charge_amount: number | null;
  currency: string | null;
  cancellation_url: string | null;
  confidence: number;
  snippet: string;
  signals: string[];
}

export interface SessionUser {
  id: string;
  email: string;
  premium_status: PremiumStatus;
  forwarding_address: string;
}

export interface TrialWithMeta extends Trial {
  reminders: Reminder[];
  instructions: CancellationInstructions | null;
  /** Milliseconds until trial_end_at (negative once the trial has ended). */
  msRemaining: number;
  needsReview: boolean;
}

export const FREE_TRIAL_LIMIT = 3;
export const PREMIUM_PRICES: Record<Plan, { amount: number; currency: string; label: string }> = {
  monthly: { amount: 2.99, currency: 'USD', label: '$2.99 / month' },
  yearly: { amount: 19.99, currency: 'USD', label: '$19.99 / year' },
};

export type ApiErrorCode =
  | 'FREE_TRIAL_LIMIT'
  | 'PREMIUM_REQUIRED'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'BAD_SIGNATURE'
  | 'INTERNAL';

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
  message: string;
  [key: string]: unknown;
}
