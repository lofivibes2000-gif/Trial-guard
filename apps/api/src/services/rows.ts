import type { PremiumStatus } from '@trialguard/shared';

/** A row from the `users` table (timestamps arrive as Date or ISO string). */
export interface UserRow {
  id: string;
  email: string;
  forwarding_address: string;
  premium_status: PremiumStatus;
  created_at: Date | string;
  deleted_at: Date | string | null;
  email_reminders_enabled: boolean;
  reminder_schedule: unknown;
}

export interface TrialRow {
  id: string;
  user_id: string;
  service_name: string;
  trial_end_at: Date | string;
  charge_amount: number | null;
  currency: string | null;
  cancellation_url: string | null;
  cancellation_phone: string | null;
  notes: string | null;
  status: 'active' | 'needs_review' | 'cancelled' | 'charged';
  source: 'manual' | 'email' | 'paste';
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ReminderRow {
  id: string;
  trial_id: string;
  remind_at: Date | string;
  channel: 'push' | 'email';
  sent_at: Date | string | null;
  status: 'pending' | 'sent' | 'cancelled' | 'failed';
  kind?: 'standard' | 'post_charge';
}

export interface InstructionsRow {
  service_name: string;
  url: string | null;
  phone: string | null;
  steps_json: unknown;
  last_verified_at: Date | string | null;
}

/** Normalises a Postgres timestamp to an ISO string. */
export function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
