import { parseAmount, currencyFromSymbol } from '../money.js';
import { SERVICE_SEEDS } from '../services.js';
import type { ParsedTrial } from '../types.js';

export interface ParseInput {
  subject?: string | null;
  body?: string | null;
  from?: string | null;
}

export const NEEDS_REVIEW_THRESHOLD = 0.65;

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

export function stripHtml(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Longest-alias-first match so "amazon prime" beats "amazon". */
const ALIAS_INDEX: { alias: string; service_name: string; canonical: boolean }[] = SERVICE_SEEDS.flatMap(
  (service) => [
    { alias: service.service_name.toLowerCase(), service_name: service.service_name, canonical: true },
    ...service.aliases.map((alias) => ({ alias: alias.toLowerCase(), service_name: service.service_name, canonical: false })),
  ],
).sort((a, b) => b.alias.length - a.alias.length);

function detectService(text: string, from: string | null): { name: string | null; score: number; signal: string } {
  const haystack = text.toLowerCase();
  for (const entry of ALIAS_INDEX) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(entry.alias)}([^a-z0-9]|$)`, 'i');
    if (pattern.test(haystack)) {
      let score = entry.canonical ? 0.35 : 0.3;
      if (from && from.toLowerCase().includes(entry.alias)) score += 0.05;
      return { name: entry.service_name, score, signal: `service:${entry.alias}` };
    }
  }

  // Nothing in the body matched — try the sender address.
  if (from) {
    const sender = from.toLowerCase();
    for (const entry of ALIAS_INDEX) {
      const domain = entry.alias.replace(/\s+/g, '');
      if (sender.includes(`${domain}.`) || sender.includes(`@${domain}`) || sender.includes(domain)) {
        return { name: entry.service_name, score: 0.2, signal: `service:sender:${entry.alias}` };
      }
    }
  }

  return { name: null, score: 0, signal: 'service:unknown' };
}

interface DateHit {
  date: Date | null;
  hasTime: boolean;
  score: number;
  signal: string;
}

function detectDate(text: string): DateHit {
  const iso = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), 23, 59, 0, 0);
    if (!Number.isNaN(d.getTime())) return { date: d, hasTime: false, score: 0.3, signal: 'date:iso' };
  }

  const monthNames = Object.keys(MONTHS).join('|');
  const textual = text.match(
    new RegExp(
      `\\b(${monthNames})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b` +
        `|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${monthNames})\\.?(?:,?\\s+(20\\d{2}))?\\b`,
      'i',
    ),
  );
  if (textual) {
    const monthName = (textual[1] ?? textual[5] ?? '').toLowerCase();
    const day = Number(textual[2] ?? textual[4]);
    const year = Number(textual[3] ?? textual[6] ?? new Date().getFullYear());
    const month = MONTHS[monthName];
    if (month !== undefined && day >= 1 && day <= 31) {
      let d = new Date(year, month, day, 23, 59, 0, 0);
      // No year given → assume the next occurrence of that date.
      if (textual[3] === undefined && textual[6] === undefined) {
        const now = new Date();
        if (d.getTime() < now.getTime() - 86_400_000) d = new Date(year + 1, month, day, 23, 59, 0, 0);
      }
      const time = extractTime(text);
      if (time) d = new Date(d.getFullYear(), d.getMonth(), d.getDate(), time.hour, time.minute, 0, 0);
      return {
        date: d,
        hasTime: Boolean(time),
        score: 0.3,
        signal: 'date:textual',
      };
    }
  }

  const numeric = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const year = Number(numeric[3]);
    // Day > 12 disambiguates DD/MM vs MM/DD.
    const day = a > 12 ? a : b > 12 ? b : a;
    const month = a > 12 ? b : b > 12 ? a : a;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const time = extractTime(text);
      const d = new Date(year, month - 1, day, time?.hour ?? 23, time?.minute ?? 59, 0, 0);
      return { date: d, hasTime: Boolean(time), score: 0.25, signal: 'date:numeric' };
    }
  }

  return { date: null, hasTime: false, score: 0, signal: 'date:none' };
}

function extractTime(text: string): { hour: number; minute: number } | null {
  const withMeridiem = text.match(/\b(?:at\s*)?(\d{1,2})[:.](\d{2})\s*([ap]m)\b/i);
  if (withMeridiem) {
    let hour = Number(withMeridiem[1]);
    const minute = Number(withMeridiem[2]);
    const meridiem = withMeridiem[3].toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour < 24 && minute < 60) return { hour, minute };
  }
  const withAt = text.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\b/i);
  if (withAt) {
    const hour = Number(withAt[1]);
    const minute = Number(withAt[2] ?? '0');
    if (hour < 24 && minute < 60) return { hour, minute };
  }
  return null;
}

function detectCancellationUrl(text: string): { url: string | null; score: number; signal: string } {
  const urls = text.match(/https?:\/\/[^\s"'<>()\[\]]+/gi) ?? [];
  const cleaned = urls.map((u) => u.replace(/[.,;:]+$/, ''));
  const cancelish = cleaned.find((u) => /cancel|unsubscribe|terminate|end-?subscription/i.test(u));
  if (cancelish) return { url: cancelish, score: 0.15, signal: 'url:cancel' };
  const known = cleaned.find((u) =>
    ALIAS_INDEX.some((entry) => u.toLowerCase().includes(entry.alias.replace(/\s+/g, '')) || u.toLowerCase().includes(entry.alias)),
  );
  if (known) return { url: known, score: 0.07, signal: 'url:service' };
  return { url: null, score: 0, signal: 'url:none' };
}

function buildSnippet(body: string): string {
  const redacted = body
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[card]')
    .replace(/\s+/g, ' ')
    .trim();
  if (redacted.length <= 160) return redacted;
  const cut = redacted.slice(0, 160);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Rules-based parser for trial confirmation emails.
 * Extracts service, end date/time, amount, currency and cancellation link, and
 * scores confidence from the signals it found.
 */
export function parseTrialEmail(input: ParseInput): ParsedTrial {
  const subject = stripHtml(input.subject ?? '');
  const body = stripHtml(input.body ?? '');
  const full = `${subject}\n${body}`.trim();
  const signals: string[] = [];

  const service = detectService(full, input.from ?? null);
  signals.push(service.signal);
  let score = service.score;

  const date = detectDate(full);
  signals.push(date.signal);
  score += date.score;
  if (date.hasTime) {
    signals.push('time:found');
    score += 0.05;
  }

  const money = parseAmount(full);
  if (money.amount !== null) {
    signals.push('amount:found');
    score += 0.15;
  }
  if (money.currency) {
    signals.push('currency:found');
    score += 0.05;
  }

  const link = detectCancellationUrl(full);
  signals.push(link.signal);
  score += link.score;

  if (/free trial|trial|expires?|renew|subscription/i.test(full)) {
    signals.push('keyword:trial');
    score += 0.05;
  }

  const confidence = Math.min(1, Number(score.toFixed(3)));

  return {
    service_name: service.name,
    trial_end_at: date.date ? date.date.toISOString() : null,
    charge_amount: money.amount,
    currency: money.currency ?? (money.amount !== null ? 'USD' : null),
    cancellation_url: link.url,
    confidence,
    snippet: buildSnippet(body || full),
    signals,
  };
}

/** A parsed result is trusted only when it is confident enough AND has a date. */
export function needsReview(parsed: ParsedTrial): boolean {
  return parsed.confidence < NEEDS_REVIEW_THRESHOLD || parsed.trial_end_at === null;
}

export { currencyFromSymbol };
