import type { Db } from '@trialguard/db';
import type { Plan } from '@trialguard/shared';
import type { IapAdapter, Product } from '../adapters/iap.adapter.js';
import { UserService } from './user.service.js';

export interface SubscriptionStatus {
  premium: boolean;
  plan: Plan | null;
  expiresAt: string | null;
  provider: string;
  products: Product[];
}

export interface SubscriptionRow {
  id: string;
  plan: Plan;
  provider: string;
  expires_at: Date | string | null;
  status: 'active' | 'expired' | 'cancelled' | 'refunded';
}

export class SubscriptionService {
  constructor(
    private readonly db: Db,
    private readonly iap: IapAdapter,
    private readonly users: UserService,
  ) {}

  async status(userId: string): Promise<SubscriptionStatus> {
    const user = await this.users.findById(userId);
    const rows = await this.db.asUser(userId, async (tx) => {
      const res = await tx.query<SubscriptionRow>(
        'select * from subscriptions where user_id = $1 order by expires_at desc nulls last limit 5',
        [userId],
      );
      return res.rows;
    });

    const active = rows.find((r) => r.status === 'active' && new Date(r.expires_at ?? 0).getTime() > Date.now());
    const premium = user?.premium_status === 'premium' && Boolean(active);

    return {
      premium,
      plan: active?.plan ?? null,
      expiresAt: active?.expires_at instanceof Date ? active.expires_at.toISOString() : (active?.expires_at ?? null),
      provider: this.iap.provider,
      products: this.iap.products(),
    };
  }

  /** Buys (or renews) Premium. The IAP adapter decides what actually happens. */
  async purchase(userId: string, plan: Plan, purchaseToken?: string): Promise<SubscriptionStatus & { ok: boolean }> {
    const result = await this.iap.purchase(userId, plan, purchaseToken);
    if (!result.ok) {
      return { ok: false, premium: false, plan: null, expiresAt: null, provider: this.iap.provider, products: this.iap.products() };
    }

    await this.grantPremium(userId, plan, result.expiresAt, result.transactionId);
    const status = await this.status(userId);
    return { ok: true, ...status };
  }

  /** Restores a previously purchased entitlement. */
  async restore(userId: string): Promise<SubscriptionStatus & { ok: boolean; restored: boolean }> {
    const result = await this.iap.restore(userId);
    if (!result.ok || !result.plan) {
      return {
        ok: false,
        restored: false,
        premium: false,
        plan: null,
        expiresAt: null,
        provider: this.iap.provider,
        products: this.iap.products(),
      };
    }
    await this.grantPremium(userId, result.plan, result.expiresAt ?? new Date().toISOString(), result.transactionId ?? 'restored');
    const status = await this.status(userId);
    return { ok: true, restored: true, ...status };
  }

  private async grantPremium(userId: string, plan: Plan, expiresAt: string, transactionId: string): Promise<void> {
    await this.db.asUser(userId, async (tx) => {
      await tx.query(`update users set premium_status = 'premium' where id = $1`, [userId]);
      await tx.query(
        `insert into subscriptions (user_id, plan, provider, expires_at, status) values ($1, $2, $3, $4, 'active')`,
        [userId, plan, this.iap.provider, expiresAt],
      );
      await tx.query(
        `insert into mock_outbox (channel, recipient, subject, body, payload) values ('iap', $1, $2, $3, $4::jsonb)`,
        [userId, `TrialGuard Premium (${plan})`, `Entitlement granted — ${transactionId}`, JSON.stringify({ transactionId, expiresAt })],
      );
    });
  }
}
