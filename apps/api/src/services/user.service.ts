import type { Db } from '@trialguard/db';
import { buildForwardingAddress } from '@trialguard/db';
import type { PremiumStatus, ReminderSpec } from '@trialguard/shared';
import { mergeSchedule } from '@trialguard/shared';
import { hashToken, randomToken } from '../lib/hash.js';
import type { UserRow } from './rows.js';

export interface MagicLinkResult {
  user: UserRow;
  /** Plain token — only returned in mock mode so a local run can complete. */
  token: string;
  expiresAt: Date;
}

export interface SessionResult {
  user: UserRow;
  sessionToken: string;
  expiresAt: Date;
}

export class UserService {
  constructor(private readonly db: Db) {}

  async findById(id: string): Promise<UserRow | null> {
    const res = await this.db.query<UserRow>('select * from users where id = $1 and deleted_at is null', [id]);
    return res.rows[0] ?? null;
  }

  async findByEmail(email: string): Promise<UserRow | null> {
    const res = await this.db.query<UserRow>('select * from users where lower(email) = lower($1) and deleted_at is null', [
      email,
    ]);
    return res.rows[0] ?? null;
  }

  async findByForwardingAddress(address: string): Promise<UserRow | null> {
    const res = await this.db.query<UserRow>(
      'select * from users where lower(forwarding_address) = lower($1) and deleted_at is null',
      [address.trim()],
    );
    return res.rows[0] ?? null;
  }

  /** Creates the account on first sign-in; reuses it afterwards. */
  async findOrCreateByEmail(email: string, forwardingDomain?: string): Promise<UserRow> {
    const normalized = email.trim().toLowerCase();
    const existing = await this.findByEmail(normalized);
    if (existing) return existing;

    const inserted = await this.db.query<UserRow>(
      'insert into users (email, forwarding_address) values ($1, $2) returning *',
      [normalized, buildForwardingAddress(forwardingDomain)],
    );
    return inserted.rows[0];
  }

  /** Issues a single-use magic-link token and returns it (the caller mails it). */
  async createMagicLink(email: string, ttlMinutes: number, forwardingDomain?: string): Promise<MagicLinkResult> {
    const user = await this.findOrCreateByEmail(email, forwardingDomain);
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
    await this.db.query(
      `insert into auth_tokens (user_id, token_hash, purpose, expires_at) values ($1, $2, 'magic_link', $3)`,
      [user.id, hashToken(token), expiresAt.toISOString()],
    );
    return { user, token, expiresAt };
  }

  /** Consumes a magic-link token and opens a session. */
  async verifyMagicLink(token: string, sessionTtlDays: number): Promise<SessionResult> {
    const res = await this.db.query<{ id: string; user_id: string; expires_at: Date | string; consumed_at: Date | string | null }>(
      `select id, user_id, expires_at, consumed_at from auth_tokens
       where token_hash = $1 and purpose = 'magic_link'`,
      [hashToken(token)],
    );
    const row = res.rows[0];
    if (!row || row.consumed_at || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new Error('This sign-in link is invalid or has expired. Request a new one.');
    }
    await this.db.query('update auth_tokens set consumed_at = now() where id = $1', [row.id]);

    const sessionToken = await this.createSession(row.user_id, sessionTtlDays);
    const user = await this.findById(row.user_id);
    if (!user) throw new Error('Account not found.');
    return { user, sessionToken, expiresAt: new Date(Date.now() + sessionTtlDays * 86_400_000) };
  }

  async createSession(userId: string, ttlDays: number): Promise<string> {
    const token = randomToken(32);
    const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
    await this.db.query('insert into sessions (user_id, token_hash, expires_at) values ($1, $2, $3)', [
      userId,
      hashToken(token),
      expiresAt.toISOString(),
    ]);
    return token;
  }

  async getUserBySession(sessionToken: string): Promise<UserRow | null> {
    const res = await this.db.query<UserRow>(
      `select u.* from sessions s
       join users u on u.id = s.user_id
       where s.token_hash = $1 and s.revoked_at is null and s.expires_at > now() and u.deleted_at is null`,
      [hashToken(sessionToken)],
    );
    return res.rows[0] ?? null;
  }

  async revokeSession(sessionToken: string): Promise<void> {
    await this.db.query('update sessions set revoked_at = now() where token_hash = $1', [hashToken(sessionToken)]);
  }

  async setPremiumStatus(userId: string, status: PremiumStatus): Promise<void> {
    await this.db.query('update users set premium_status = $2 where id = $1', [userId, status]);
  }

  async updateReminderPreferences(
    userId: string,
    prefs: { email_reminders_enabled?: boolean; reminder_schedule?: ReminderSpec[] },
  ): Promise<UserRow | null> {
    await this.db.asUser(userId, async (tx) => {
      if (typeof prefs.email_reminders_enabled === 'boolean') {
        await tx.query('update users set email_reminders_enabled = $2 where id = $1', [
          userId,
          prefs.email_reminders_enabled,
        ]);
      }
      if (Array.isArray(prefs.reminder_schedule)) {
        await tx.query('update users set reminder_schedule = $2::jsonb where id = $1', [
          userId,
          JSON.stringify(prefs.reminder_schedule),
        ]);
      }
    });
    return this.findById(userId);
  }

  /** The user's customised schedule merged over the product defaults. */
  async effectiveSchedule(userId: string): Promise<ReminderSpec[]> {
    const user = await this.findById(userId);
    const custom = Array.isArray(user?.reminder_schedule) ? (user.reminder_schedule as ReminderSpec[]) : [];
    return mergeSchedule(custom);
  }
}
