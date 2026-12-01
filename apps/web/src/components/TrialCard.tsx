'use client';

import Link from 'next/link';
import type { TrialWithMeta } from '@trialguard/shared';
import Countdown from './Countdown';
import { formatMoney, formatLocalDateTime } from '@/lib/format';

interface TrialCardProps {
  trial: TrialWithMeta;
  onOpen?: (trial: TrialWithMeta) => void;
}

const STATUS_LABEL: Record<string, string> = {
  active: 'Active',
  needs_review: 'Needs review',
  cancelled: 'Cancelled',
  charged: 'Charged',
};

export default function TrialCard({ trial, onOpen }: TrialCardProps) {
  const statusClass =
    trial.status === 'active'
      ? 'chip chip--active'
      : trial.status === 'needs_review'
        ? 'chip chip--review'
        : trial.status === 'charged'
          ? 'chip chip--danger'
          : 'chip';

  return (
    <article className="card">
      <div className="card__row">
        <div style={{ minWidth: 0 }}>
          <h3 className="card__title">{trial.service_name}</h3>
          <div className="card__meta">{formatLocalDateTime(trial.trial_end_at)}</div>
        </div>
        <span className={statusClass}>{STATUS_LABEL[trial.status] ?? trial.status}</span>
      </div>

      {trial.status === 'active' || trial.status === 'needs_review' ? (
        <Countdown endAt={trial.trial_end_at} />
      ) : null}

      <div className="card__row" style={{ marginTop: 10, alignItems: 'center' }}>
        <span className="muted">
          {trial.charge_amount === null ? 'Amount unknown' : formatMoney(trial.charge_amount, trial.currency)}
          {trial.source === 'email' ? ' · from email' : trial.source === 'paste' ? ' · from pasted email' : ''}
        </span>
        {onOpen ? (
          <button type="button" className="btn btn--soft btn--sm" onClick={() => onOpen(trial)}>
            Open
          </button>
        ) : (
          <Link className="btn btn--soft btn--sm" href={`/trial/${trial.id}`}>
            Open
          </Link>
        )}
      </div>
    </article>
  );
}
