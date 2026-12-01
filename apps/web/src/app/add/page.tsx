'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { QUICK_PRESETS, countdownParts, defaultTrialEnd, toDateTimeLocalValue } from '@trialguard/shared';
import { apiPost, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import PaywallPanel from '@/components/PaywallPanel';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'INR'];

export default function AddTrialPage() {
  const { user, status, premium, refresh } = useSession();
  const router = useRouter();

  const [service, setService] = useState('');
  const [endAt, setEndAt] = useState(() => toDateTimeLocalValue(defaultTrialEnd()));
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [cancelUrl, setCancelUrl] = useState('');
  const [cancelPhone, setCancelPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paywall, setPaywall] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    const end = new Date(endAt);
    if (Number.isNaN(end.getTime())) {
      setPreview(null);
      return;
    }
    const parts = countdownParts(end.getTime() - Date.now());
    if (parts.expired) setPreview('already ended');
    else if (parts.days > 0) setPreview(`${parts.days}d ${parts.hours}h ${parts.minutes}m left`);
    else if (parts.hours > 0) setPreview(`${parts.hours}h ${parts.minutes}m left`);
    else setPreview(`${parts.minutes}m left`);
  }, [endAt]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setPaywall(null);
    try {
      await apiPost('/api/trials', {
        service_name: service.trim(),
        trial_end_at: new Date(endAt).toISOString(),
        charge_amount: amount.trim() === '' ? null : Number(amount),
        currency,
        cancellation_url: cancelUrl.trim() === '' ? null : cancelUrl.trim(),
        cancellation_phone: cancelPhone.trim() === '' ? null : cancelPhone.trim(),
        notes: notes.trim() === '' ? null : notes.trim(),
        source: 'manual',
      });
      setSaved(true);
      window.setTimeout(() => router.push('/dashboard'), 600);
    } catch (err) {
      if (err instanceof ApiError && err.isPaywall) {
        setPaywall(err.body.feature ?? err.body.code ?? 'This feature');
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not save the trial. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost<{ trial: { id: string }; needs_review: boolean }>('/api/trials/paste', {
        text: pasteText,
      });
      void refresh();
      router.push(`/trial/${result.trial.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not read that email. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (paywall) {
    return (
      <div className="shell">
        <PaywallPanel feature={paywall} onPurchased={() => void refresh()} />
      </div>
    );
  }

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Add a trial</h1>
        <span className="muted">{premium ? 'Premium' : 'Free plan'}</span>
      </div>

      {saved ? (
        <div className="banner banner--info">Saved. Taking you to your dashboard…</div>
      ) : null}

      <form onSubmit={submit} className="card">
        <div className="presets">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`preset${service === preset ? ' preset--active' : ''}`}
              onClick={() => setService(preset)}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="service">Service</label>
          <input
            id="service"
            value={service}
            onChange={(e) => setService(e.target.value)}
            placeholder="Netflix, Spotify, Adobe…"
            autoComplete="off"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="end">Trial ends</label>
          <input id="end" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} required />
          <div className="field__hint">Your local time. {preview ? <strong>{preview}</strong> : null}</div>
        </div>

        <div className="field field--inline">
          <div className="field">
            <label htmlFor="amount">Charge amount</label>
            <input
              id="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="15.49"
            />
          </div>
          <div className="field" style={{ maxWidth: 110 }}>
            <label htmlFor="currency">Currency</label>
            <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="url">Cancellation link (optional)</label>
          <input
            id="url"
            type="url"
            inputMode="url"
            value={cancelUrl}
            onChange={(e) => setCancelUrl(e.target.value)}
            placeholder="https://…"
          />
        </div>

        <div className="field">
          <label htmlFor="phone">Cancellation phone (optional)</label>
          <input
            id="phone"
            type="tel"
            value={cancelPhone}
            onChange={(e) => setCancelPhone(e.target.value)}
            placeholder="1-800-000-0000"
          />
        </div>

        <div className="field">
          <label htmlFor="notes">Notes (optional)</label>
          <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering" />
        </div>

        {error ? <div className="banner banner--error">{error}</div> : null}

        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save trial'}
        </button>
      </form>

      <div className="card card--flat">
        <div className="card__row">
          <div>
            <h3>Got the email instead?</h3>
            <p className="muted" style={{ margin: 0 }}>
              Paste the trial email text and we will read the details for you.
            </p>
          </div>
          <button type="button" className="btn btn--soft btn--sm" onClick={() => setPasteOpen((v) => !v)}>
            {pasteOpen ? 'Hide' : 'Paste'}
          </button>
        </div>

        {pasteOpen ? (
          <div style={{ marginTop: 14 }}>
            <div className="field">
              <label htmlFor="paste">Email text</label>
              <textarea
                id="paste"
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder="Your Netflix trial ends on…"
              />
            </div>
            <button type="button" className="btn btn--soft" disabled={busy || pasteText.trim().length < 10} onClick={() => void paste()}>
              {busy ? 'Reading…' : 'Read and save'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
