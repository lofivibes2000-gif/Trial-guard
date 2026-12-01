'use client';

import { useState } from 'react';
import { apiPost, ApiError } from '@/lib/api';

interface PaywallPanelProps {
  /** Why the paywall is showing. */
  feature?: string;
  onPurchased?: () => void;
}

const FEATURES = [
  'Unlimited active trials',
  'Email forwarding — we read the trial email for you',
  'Custom reminder times',
  'Calendar export',
  'No ads, ever',
];

export default function PaywallPanel({ feature, onPurchased }: PaywallPanelProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const buy = async (plan: 'monthly' | 'yearly') => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiPost<{ ok: boolean; premium: boolean }>('/api/subscriptions/purchase', { plan });
      if (result.ok) {
        setMessage('Premium is active. Thank you!');
        onPurchased?.();
      } else {
        setMessage('That purchase did not go through. Try again or restore a previous purchase.');
      }
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Purchase failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiPost<{ ok: boolean; restored: boolean }>('/api/subscriptions/restore');
      setMessage(result.restored ? 'Purchase restored.' : 'No previous purchase found.');
      if (result.restored) onPurchased?.();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="paywall">
      <h2>TrialGuard Premium</h2>
      <p className="lede" style={{ fontSize: 15 }}>
        {feature
          ? `“${feature}” is a Premium feature. Upgrade to unlock it and every other Premium perk.`
          : 'Never get surprise-charged again — with every reminder and every service covered.'}
      </p>

      <ul>
        {FEATURES.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      <div className="plan plan--active">
        <div className="plan__price">$2.99 / month</div>
        <div className="muted">Cancel anytime · sandbox purchase</div>
      </div>
      <div className="plan">
        <div className="plan__price">$19.99 / year</div>
        <div className="muted">Two months free · sandbox purchase</div>
      </div>

      <div className="btn-row">
        <button type="button" className="btn" disabled={busy} onClick={() => buy('monthly')}>
          {busy ? 'Working…' : 'Go monthly'}
        </button>
        <button type="button" className="btn btn--soft" disabled={busy} onClick={() => buy('yearly')}>
          Go yearly
        </button>
      </div>
      <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 10, width: '100%' }} disabled={busy} onClick={restore}>
        Restore purchases
      </button>

      {message ? <p className="small" style={{ marginTop: 12, marginBottom: 0 }}>{message}</p> : null}
    </div>
  );
}
