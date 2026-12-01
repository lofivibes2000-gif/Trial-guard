'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiPost, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import PaywallPanel from '@/components/PaywallPanel';

export default function SubscriptionPage() {
  const { user, status, premium, refresh } = useSession();
  const router = useRouter();
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  const restore = async () => {
    setBusy(true);
    try {
      const result = await apiPost<{ restored: boolean }>('/api/subscriptions/restore');
      setNotice(result.restored ? 'Purchase restored.' : 'No previous purchase found.');
      await refresh();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Subscription</h1>
        <Link className="muted" href="/settings">
          Settings
        </Link>
      </div>

      {notice ? <div className="banner banner--info">{notice}</div> : null}

      <div className="card">
        <div className="card__row">
          <div>
            <h3 style={{ margin: 0 }}>TrialGuard Premium</h3>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              {premium ? 'Active — thank you.' : 'Not active on this account.'}
            </p>
          </div>
          <span className={premium ? 'chip chip--premium' : 'chip'}>{premium ? 'Premium' : 'Free'}</span>
        </div>
        {premium ? (
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 12 }} disabled={busy} onClick={() => void restore()}>
            Restore purchases
          </button>
        ) : null}
      </div>

      {!premium ? <PaywallPanel onPurchased={() => void refresh()} /> : null}

      <div className="card card--flat">
        <h3>Virtual cards</h3>
        <p className="muted" style={{ marginBottom: 0 }}>
          Coming soon — a card that is cancelled automatically when the trial ends. We are not building it yet, and we
          will not pretend it exists.
        </p>
        <span className="chip">Coming soon</span>
      </div>
    </div>
  );
}
