'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { TrialWithMeta } from '@trialguard/shared';
import { apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import AdBanner from '@/components/AdBanner';
import TrialCard from '@/components/TrialCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';

export default function DashboardPage() {
  const { user, status } = useSession();
  const router = useRouter();
  const [trials, setTrials] = useState<TrialWithMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<{ trials: TrialWithMeta[] }>('/api/trials');
      setTrials(data.trials);
    } catch {
      setError('We could not load your trials. Check your connection and try again.');
    }
  }, []);

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const review = (trials ?? []).filter((t) => t.status === 'needs_review');
  const active = (trials ?? []).filter((t) => t.status === 'active');
  const past = (trials ?? []).filter((t) => t.status === 'cancelled' || t.status === 'charged');

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Your trials</h1>
        <span className="muted">{active.length} active</span>
      </div>

      {trials === null && !error ? <LoadingState label="Loading your trials…" /> : null}
      {error ? <ErrorState message={error} onRetry={() => void load()} /> : null}

      {trials !== null && trials.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="🗓️"
            title="Add your first trial"
            body="It takes under 20 seconds: the service, when it ends and what it costs. We do the reminding."
            action={
              <Link className="btn" href="/add">
                Add a trial
              </Link>
            }
          />
        </div>
      ) : null}

      {review.length > 0 ? (
        <>
          <div className="section-label">Needs your eyes</div>
          <div className="banner banner--warn">
            We could not read one of your forwarded emails with confidence. Check the details so the reminders are right.
          </div>
          {review.map((trial) => (
            <TrialCard key={trial.id} trial={trial} />
          ))}
        </>
      ) : null}

      {active.length > 0 ? (
        <>
          <div className="section-label">Ending soonest</div>
          {active.map((trial) => (
            <TrialCard key={trial.id} trial={trial} />
          ))}
        </>
      ) : null}

      <AdBanner placement="dashboard_banner" />

      {past.length > 0 ? (
        <>
          <div className="section-label">Finished</div>
          {past.map((trial) => (
            <TrialCard key={trial.id} trial={trial} />
          ))}
        </>
      ) : null}

      {trials !== null && trials.length > 0 ? (
        <Link className="btn btn--ghost" href="/add">
          Add another trial
        </Link>
      ) : null}
    </div>
  );
}
