import type { Db } from '@trialguard/db';
import type { AppEnv } from '../env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface MailAdapter {
  readonly provider: string;
  send(message: MailMessage): Promise<{ delivered: boolean; id?: string }>;
}

/**
 * Mock mail: stores the message in the `mock_outbox` table and prints it to
 * the console so a local run works without any credentials.
 */
class MockMailAdapter implements MailAdapter {
  readonly provider = 'mock';

  constructor(private readonly db: Db) {}

  async send(message: MailMessage): Promise<{ delivered: boolean; id?: string }> {
    await this.db.query(
      `insert into mock_outbox (channel, recipient, subject, body, payload) values ('email', $1, $2, $3, $4::jsonb)`,
      [message.to, message.subject, message.text, JSON.stringify({ html: message.html ?? null })],
    );
    console.log(`[mail:mock] → ${message.to} — ${message.subject}`);
    return { delivered: true, id: 'mock' };
  }
}

/** Resend: real transactional email delivery. */
class ResendMailAdapter implements MailAdapter {
  readonly provider = 'resend';

  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send(message: MailMessage): Promise<{ delivered: boolean; id?: string }> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!res.ok) {
      throw new Error(`Resend delivery failed (${res.status}): ${await res.text()}`);
    }
    const body = (await res.json()) as { id?: string };
    return { delivered: true, id: body.id };
  }
}

export function createMailAdapter(env: AppEnv, db: Db): MailAdapter {
  if (env.mail.provider === 'resend' && env.mail.resendApiKey) {
    return new ResendMailAdapter(env.mail.resendApiKey, env.mail.from);
  }
  return new MockMailAdapter(db);
}
