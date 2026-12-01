import type { Db } from '@trialguard/db';
import type { Plan } from '@trialguard/shared';
import { PREMIUM_PRICES } from '@trialguard/shared';
import type { AppEnv } from '../env.js';

export interface PurchaseResult {
  ok: boolean;
  plan: Plan;
  expiresAt: string;
  transactionId: string;
}

export interface RestoreResult {
  ok: boolean;
  plan?: Plan;
  expiresAt?: string;
  transactionId?: string;
}

export interface Product {
  plan: Plan;
  productId: string;
  price: string;
  title: string;
}

export interface IapAdapter {
  readonly provider: string;
  purchase(userId: string, plan: Plan, purchaseToken?: string): Promise<PurchaseResult>;
  restore(userId: string): Promise<RestoreResult>;
  products(): Product[];
}

/**
 * Mock IAP — always succeeds, which is what the sandbox/purchase flows in
 * the acceptance criteria run against. Replace with RevenueCat (or the
 * stores' native SDK) before shipping; the interface is the seam.
 */
class MockIapAdapter implements IapAdapter {
  readonly provider = 'mock';

  constructor(private readonly db: Db) {}

  async purchase(_userId: string, plan: Plan): Promise<PurchaseResult> {
    return {
      ok: true,
      plan,
      expiresAt: addPeriod(new Date(), plan).toISOString(),
      transactionId: `mock_txn_${Date.now()}`,
    };
  }

  /**
   * Sandbox restore: the entitlement already on the account is returned, which
   * is what a store restore does.
   */
  async restore(userId: string): Promise<RestoreResult> {
    const res = await this.db.query<{ plan: Plan; expires_at: Date | string }>(
      `select plan, expires_at from subscriptions
       where user_id = $1 and status = 'active' and expires_at > now()
       order by expires_at desc limit 1`,
      [userId],
    );
    const row = res.rows[0];
    if (!row) return { ok: false };
    return {
      ok: true,
      plan: row.plan,
      expiresAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at),
      transactionId: 'mock_restore',
    };
  }

  products(): Product[] {
    return buildProducts('mock', 'com.trialguard.premium.monthly', 'com.trialguard.premium.yearly');
  }
}

/**
 * RevenueCat — validates a purchase with the RevenueCat API. The API key and
 * the app user id must be configured before this adapter is used.
 */
class RevenueCatIapAdapter implements IapAdapter {
  readonly provider = 'revenuecat';

  constructor(
    private readonly apiKey: string,
    private readonly productMonthly: string,
    private readonly productYearly: string,
  ) {}

  private async request(path: string, body?: unknown): Promise<Response> {
    return fetch(`https://api.revenuecat.com/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async purchase(userId: string, plan: Plan, purchaseToken?: string): Promise<PurchaseResult> {
    const productId = plan === 'monthly' ? this.productMonthly : this.productYearly;
    if (!purchaseToken) {
      // Without a store receipt/token there is nothing to validate — the
      // mock entitlement is used until a real purchase token is supplied.
      return {
        ok: false,
        plan,
        expiresAt: addPeriod(new Date(), plan).toISOString(),
        transactionId: 'missing_purchase_token',
      };
    }
    const res = await this.request(`/subscribers/${encodeURIComponent(userId)}/products/${productId}/purchase_api`, {
      purchase_token: purchaseToken,
    });
    if (!res.ok) {
      return {
        ok: false,
        plan,
        expiresAt: addPeriod(new Date(), plan).toISOString(),
        transactionId: 'revenuecat_error',
      };
    }
    const body = (await res.json()) as { expires_at?: string; transaction_id?: string };
    return {
      ok: true,
      plan,
      expiresAt: body.expires_at ?? addPeriod(new Date(), plan).toISOString(),
      transactionId: body.transaction_id ?? 'revenuecat',
    };
  }

  async restore(userId: string): Promise<RestoreResult> {
    const res = await this.request(`/subscribers/${encodeURIComponent(userId)}`);
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as {
      subscriber?: { entitlements?: Record<string, { expires_date?: string }> };
    };
    const entitlements = body.subscriber?.entitlements ?? {};
    const monthly = entitlements[this.productMonthly];
    const yearly = entitlements[this.productYearly];
    if (monthly?.expires_date) {
      return { ok: true, plan: 'monthly', expiresAt: monthly.expires_date, transactionId: 'revenuecat' };
    }
    if (yearly?.expires_date) {
      return { ok: true, plan: 'yearly', expiresAt: yearly.expires_date, transactionId: 'revenuecat' };
    }
    return { ok: false };
  }

  products(): Product[] {
    return buildProducts('revenuecat', this.productMonthly, this.productYearly);
  }
}

function buildProducts(provider: string, monthlyId: string, yearlyId: string): Product[] {
  return [
    {
      plan: 'monthly',
      productId: monthlyId,
      price: PREMIUM_PRICES.monthly.label,
      title: 'Premium monthly',
    },
    {
      plan: 'yearly',
      productId: yearlyId,
      price: PREMIUM_PRICES.yearly.label,
      title: 'Premium yearly',
    },
  ];
}

function addPeriod(from: Date, plan: Plan): Date {
  const d = new Date(from.getTime());
  if (plan === 'monthly') d.setMonth(d.getMonth() + 1);
  else d.setFullYear(d.getFullYear() + 1);
  return d;
}

export function createIapAdapter(env: AppEnv, db: Db): IapAdapter {
  if (env.iap.provider === 'revenuecat' && env.iap.revenuecatApiKey) {
    return new RevenueCatIapAdapter(env.iap.revenuecatApiKey, env.iap.productMonthly, env.iap.productYearly);
  }
  return new MockIapAdapter(db);
}
