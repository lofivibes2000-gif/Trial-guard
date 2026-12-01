import type { Db } from '@trialguard/db';
import type { ParsedTrial, TrialWithMeta } from '@trialguard/shared';
import { needsReview, parseTrialEmail } from '@trialguard/shared';
import type { InboundEmail } from '../adapters/inbound-email.adapter.js';
import type { MailAdapter } from '../adapters/mail.adapter.js';
import type { PushAdapter } from '../adapters/push.adapter.js';
import { TrialService } from './trial.service.js';
import { UserService } from './user.service.js';

export interface IngestResult {
  status: 'created' | 'needs_review' | 'ignored';
  trial?: TrialWithMeta;
  confidence: number;
  reason?: string;
}

/**
 * Turns a forwarded email into a trial.
 *
 * The full body is never stored — only the extracted fields, a short snippet
 * and the parser's confidence score.
 */
export class IngestionService {
  constructor(
    private readonly db: Db,
    private readonly users: UserService,
    private readonly trials: TrialService,
    private readonly push: PushAdapter,
    private readonly mail: MailAdapter,
  ) {}

  async ingest(email: InboundEmail): Promise<IngestResult> {
    const user = await this.users.findByForwardingAddress(email.to);
    if (!user) {
      return { status: 'ignored', confidence: 0, reason: 'unknown_forwarding_address' };
    }

    const parsed: ParsedTrial = parseTrialEmail({
      subject: email.subject,
      body: email.text || email.html,
      from: email.from,
    });

    const premium = user.premium_status === 'premium';
    const review = needsReview(parsed);
    // Free accounts park forwarded emails in the review queue — automatic
    // forwarding is a Premium feature, but the data is never dropped.
    const autoActivate = premium && !review;

    const schedule = await this.users.effectiveSchedule(user.id);
    const trial = await this.trials.create(
      user.id,
      {
        service_name: parsed.service_name ?? (email.subject?.trim() || 'Unknown service'),
        trial_end_at: parsed.trial_end_at ?? new Date(Date.now() + 7 * 86_400_000).toISOString(),
        charge_amount: parsed.charge_amount,
        currency: parsed.currency,
        cancellation_url: parsed.cancellation_url,
        notes: parsed.snippet || null,
        source: 'email',
      },
      {
        premium,
        autoActivate,
        schedule,
        emailRemindersEnabled: user.email_reminders_enabled,
      },
    );

    await this.recordIngest(user.id, email, parsed);

    await this.notify(user.id, trial, parsed, review);

    return {
      status: review ? 'needs_review' : 'created',
      trial,
      confidence: parsed.confidence,
    };
  }

  private async recordIngest(userId: string, email: InboundEmail, parsed: ParsedTrial): Promise<void> {
    await this.db.asUser(userId, async (tx) => {
      await tx.query(
        `insert into email_ingests (user_id, from_address, subject, extracted_json, parse_confidence)
         values ($1, $2, $3, $4::jsonb, $5)`,
        [
          userId,
          email.from ?? null,
          email.subject ?? null,
          JSON.stringify({
            service_name: parsed.service_name,
            trial_end_at: parsed.trial_end_at,
            charge_amount: parsed.charge_amount,
            currency: parsed.currency,
            cancellation_url: parsed.cancellation_url,
            snippet: parsed.snippet,
            signals: parsed.signals,
          }),
          parsed.confidence,
        ],
      );
    });
  }

  private async notify(userId: string, trial: TrialWithMeta, parsed: ParsedTrial, review: boolean): Promise<void> {
    const trialUrl = `/trial/${trial.id}`;
    if (review) {
      await this.push.send(userId, {
        title: 'We need a hand with this trial',
        body: `We found "${trial.service_name}" but were not sure of the details. Tap to review it.`,
        url: trialUrl,
        data: { trial_id: trial.id },
      });
      await this.mail.send({
        to: (await this.users.findById(userId))?.email ?? '',
        subject: `Confirm your ${trial.service_name} trial`,
        text: `We found a ${trial.service_name} trial in your forwarded email but the details were not clear (confidence ${Math.round(
          parsed.confidence * 100,
        )}%). Open TrialGuard to confirm the end date and amount: ${trialUrl}`,
      });
      return;
    }

    await this.push.send(userId, {
      title: `${trial.service_name} trial added`,
      body: `Ends ${new Date(trial.trial_end_at).toLocaleString()}. We'll remind you before it charges.`,
      url: trialUrl,
      data: { trial_id: trial.id },
    });
  }
}
