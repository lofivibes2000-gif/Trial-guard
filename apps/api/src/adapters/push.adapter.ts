import type { Db } from '@trialguard/db';
import type { AppEnv } from '../env.js';

export interface PushMessage {
  title: string;
  body: string;
  /** Deep link into the app, e.g. "/trial/<id>". */
  url?: string;
  data?: Record<string, unknown>;
}

export interface PushAdapter {
  readonly provider: string;
  send(userId: string, message: PushMessage): Promise<{ delivered: number; failed: number }>;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
}

async function loadSubscriptions(db: Db, userId: string): Promise<PushSubscriptionRow[]> {
  const res = await db.query<PushSubscriptionRow>(
    'select endpoint, p256dh, auth from push_subscriptions where user_id = $1',
    [userId],
  );
  return res.rows;
}

/** Mock push: records the message in `mock_outbox` instead of delivering it. */
class MockPushAdapter implements PushAdapter {
  readonly provider = 'mock';

  constructor(private readonly db: Db) {}

  async send(userId: string, message: PushMessage): Promise<{ delivered: number; failed: number }> {
    await this.db.query(
      `insert into mock_outbox (channel, recipient, subject, body, payload) values ('push', $1, $2, $3, $4::jsonb)`,
      [userId, message.title, message.body, JSON.stringify(message.data ?? {})],
    );
    console.log(`[push:mock] → ${userId} — ${message.title}: ${message.body}`);
    return { delivered: 1, failed: 0 };
  }
}

/** Web Push (VAPID) — used by the PWA. */
class WebPushAdapter implements PushAdapter {
  readonly provider = 'webpush';

  constructor(
    private readonly db: Db,
    private readonly publicKey: string,
    private readonly privateKey: string,
    private readonly subject: string,
  ) {}

  async send(userId: string, message: PushMessage): Promise<{ delivered: number; failed: number }> {
    const webpush = await import('web-push');
    webpush.default.setVapidDetails(this.subject, this.publicKey, this.privateKey);

    const subscriptions = await loadSubscriptions(this.db, userId);
    const payload = JSON.stringify({
      title: message.title,
      body: message.body,
      url: message.url ?? '/',
      data: message.data ?? {},
    });

    let delivered = 0;
    let failed = 0;
    for (const sub of subscriptions) {
      try {
        await webpush.default.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh ?? '', auth: sub.auth ?? '' } },
          payload,
        );
        delivered += 1;
      } catch (err) {
        failed += 1;
        // 404/410 mean the browser dropped the subscription — clean it up.
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await this.db.query('delete from push_subscriptions where user_id = $1 and endpoint = $2', [userId, sub.endpoint]);
        }
      }
    }
    return { delivered, failed };
  }
}

/**
 * Expo push notifications. Expo devices register with an
 * `ExponentPushToken[...]` endpoint, which the adapter recognises and routes
 * to Expo instead of Web Push.
 */
class ExpoPushAdapter implements PushAdapter {
  readonly provider = 'expo';

  constructor(
    private readonly db: Db,
    private readonly accessToken: string,
  ) {}

  async send(userId: string, message: PushMessage): Promise<{ delivered: number; failed: number }> {
    const subscriptions = await loadSubscriptions(this.db, userId);
    const expoTokens = subscriptions.map((s) => s.endpoint).filter((e) => e.startsWith('ExponentPushToken['));
    if (expoTokens.length === 0) return { delivered: 0, failed: 0 };

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.accessToken}` },
      body: JSON.stringify({
        to: expoTokens,
        title: message.title,
        body: message.body,
        data: { url: message.url ?? '/', ...(message.data ?? {}) },
        sound: 'default',
      }),
    });
    if (!res.ok) {
      return { delivered: 0, failed: expoTokens.length };
    }
    return { delivered: expoTokens.length, failed: 0 };
  }
}

export function createPushAdapter(env: AppEnv, db: Db): PushAdapter {
  if (env.push.provider === 'webpush' && env.push.vapidPublicKey && env.push.vapidPrivateKey) {
    return new WebPushAdapter(db, env.push.vapidPublicKey, env.push.vapidPrivateKey, env.push.vapidSubject);
  }
  if (env.push.provider === 'expo' && env.push.expoAccessToken) {
    return new ExpoPushAdapter(db, env.push.expoAccessToken);
  }
  return new MockPushAdapter(db);
}
