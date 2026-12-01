export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  expired: boolean;
}

export function countdownParts(msRemaining: number): CountdownParts {
  const totalMs = msRemaining;
  const abs = Math.abs(Math.floor(totalMs / 1000));
  return {
    days: Math.floor(abs / 86400),
    hours: Math.floor((abs % 86400) / 3600),
    minutes: Math.floor((abs % 3600) / 60),
    seconds: abs % 60,
    totalMs,
    expired: totalMs <= 0,
  };
}

/** Big, human countdown text, e.g. "3d 4h 12m" or "2h 15m" or "42m 08s". */
export function formatCountdown(msRemaining: number): string {
  const p = countdownParts(msRemaining);
  if (p.expired) return 'Ended';
  if (p.days > 0) return `${p.days}d ${p.hours}h ${p.minutes}m`;
  if (p.hours > 0) return `${p.hours}h ${p.minutes}m`;
  return `${p.minutes}m ${p.seconds}s`;
}

/** Local, human-readable date/time — e.g. "Mar 14, 2026, 11:59 PM". */
export function formatLocalDateTime(iso: string | Date, locale = 'en-US'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}

export function formatLocalDate(iso: string | Date, locale = 'en-US'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
}

/** Value for an <input type="datetime-local"> in the browser's timezone. */
export function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Default trial end: 7 days from now at 23:59 local time. */
export function defaultTrialEnd(now: Date = new Date()): Date {
  const d = new Date(now.getTime());
  d.setDate(d.getDate() + 7);
  d.setHours(23, 59, 0, 0);
  return d;
}

export function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}
