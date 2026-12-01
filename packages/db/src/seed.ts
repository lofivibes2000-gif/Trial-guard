import { SERVICE_SEEDS } from '@trialguard/shared';
import type { Db } from './client.js';
import { buildForwardingAddress } from './forwarding.js';

/**
 * Seeds the 25 cancellation instruction sets (service name, URL, phone,
 * short steps). Idempotent — re-running refreshes the values.
 */
export async function seedCancellationInstructions(db: Db): Promise<number> {
  for (const service of SERVICE_SEEDS) {
    await db.query(
      `insert into cancellation_instructions (service_name, url, phone, steps_json, last_verified_at)
       values ($1, $2, $3, $4::jsonb, $5)
       on conflict (service_name) do update
         set url = excluded.url,
             phone = excluded.phone,
             steps_json = excluded.steps_json,
             last_verified_at = excluded.last_verified_at`,
      [service.service_name, service.url, service.phone, JSON.stringify(service.steps), service.last_verified_at],
    );
  }
  return SERVICE_SEEDS.length;
}

/**
 * Creates a demo account with two upcoming trials so a fresh local install
 * has something to look at. Safe to run repeatedly.
 */
export async function seedDemoUser(db: Db, email = 'demo@trialguard.app'): Promise<{ id: string; email: string }> {
  const existing = await db.query<{ id: string }>('select id from users where email = $1', [email]);
  let userId = existing.rows[0]?.id;

  if (!userId) {
    const inserted = await db.query<{ id: string }>(
      `insert into users (email, forwarding_address) values ($1, $2) returning id`,
      [email, buildForwardingAddress()],
    );
    userId = inserted.rows[0].id;
  }

  const trials = await db.query<{ count: string }>('select count(*)::text as count from trials where user_id = $1', [userId]);
  if (Number(trials.rows[0]?.count ?? '0') === 0) {
    const now = Date.now();
    const demoTrials = [
      { name: 'Netflix', days: 2, amount: 15.49, currency: 'USD' },
      { name: 'Spotify', days: 9, amount: 11.99, currency: 'USD' },
    ];
    for (const t of demoTrials) {
      const end = new Date(now + t.days * 86_400_000);
      end.setHours(23, 59, 0, 0);
      await db.query(
        `insert into trials (user_id, service_name, trial_end_at, charge_amount, currency, source)
         values ($1, $2, $3, $4, $5, 'manual')`,
        [userId, t.name, end.toISOString(), t.amount, t.currency],
      );
    }
  }

  return { id: userId, email };
}
