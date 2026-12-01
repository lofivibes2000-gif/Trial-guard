'use client';

import { useEffect, useState } from 'react';
import { countdownParts } from '@/lib/format';

interface CountdownProps {
  endAt: string;
  /** Small label under the number. */
  label?: string;
}

/**
 * The big countdown on the dashboard and the trial detail screen.
 *
 * The first client render matches the server (no value yet) and the timer
 * starts right after mount — otherwise the server and the client would
 * disagree on the remaining time and React would report a hydration error.
 */
export default function Countdown({ endAt, label }: CountdownProps) {
  const [ms, setMs] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setMs(new Date(endAt).getTime() - Date.now());
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [endAt]);

  if (ms === null) {
    return (
      <div>
        <div className="countdown countdown--over">—</div>
        <div className="countdown__label">{label ?? 'left'}</div>
      </div>
    );
  }

  const parts = countdownParts(ms);
  const text = parts.expired
    ? 'Ended'
    : parts.days > 0
      ? `${parts.days}d ${parts.hours}h ${parts.minutes}m`
      : parts.hours > 0
        ? `${parts.hours}h ${parts.minutes}m`
        : `${parts.minutes}m ${parts.seconds}s`;

  const modifier = parts.expired ? ' countdown--over' : parts.days === 0 && parts.hours < 24 ? ' countdown--soon' : '';

  return (
    <div>
      <div className={`countdown${modifier}`}>{text}</div>
      <div className="countdown__label">{parts.expired ? (label ?? 'trial ended') : (label ?? 'left')}</div>
    </div>
  );
}
