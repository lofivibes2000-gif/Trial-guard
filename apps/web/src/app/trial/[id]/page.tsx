'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { TrialWithMeta } from '@trialguard/shared';
import { apiFetch, apiPatch, apiPost, apiPut, ApiError } from '@/lib/api';
import { formatLocalDateTime, formatMoney } from '@/lib/format';
import { useSession } from '@/lib/session';
import Countdown from '@/components/Countdown';
import CopyButton from '@/components/CopyButton';
import { ErrorState, LoadingState } from '@/components/States';
import PaywallPanel from '@/components/PaywallPanel';

export default function TrialDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, status, premium, refresh } = useSession();

  const [trial, setTrial] = useState<TrialWithMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [paywall, setPaywall] = useState(false);
  const [editTimes, setEditTimes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<{ trial: TrialWithMeta }>(`/api/trials/${params.id}`);
      setTrial(data.trial);
    } catch {
      setError('We could not open that trial.');
    }
  }, [params.id]);

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  useEffect(() => {
    if (user && params.id) void load();
  }, [user, params.id, load]);

  const act = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(message);
      await load();
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.isPaywall) {
        setPaywall(true);
      } else {
        setError(err instanceof ApiError ? err.message : 'That did not work. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const markCancelled = () =>
    act(async () => {
      await apiPost(`/api/trials/${params.id}/cancel`);
    }, 'Marked as cancelled. All future reminders stopped.');

  const openCancelPage = () => {
    const url = trial?.cancellation_url ?? trial?.instructions?.url;
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      setNotice('Opened the cancellation page in a new tab. Mark it cancelled when you are done.');
      return;
    }
    setNotice('This service has no cancellation link yet — use the phone number or the steps below.');
  };

  const reportCharge = (charged: boolean) =>
    act(async () => {
      await apiPost(`/api/trials/${params.id}/charge-report`, { charged });
    }, charged ? 'Marked as charged.' : 'Marked as not charged.');

  const saveReminderTimes = async () => {
    const reminders = (trial?.reminders ?? [])
      .filter((r) => r.status === 'pending')
      .map((r) => ({
        remind_at: editTimes[r.id] ? new Date(editTimes[r.id]).toISOString() : r.remind_at,
        channel: r.channel,
      }));
    await act(async () => {
      await apiPut(`/api/trials/${params.id}/reminders`, { reminders });
    }, 'Reminder times updated.');
  };

  if (paywall) {
    return (
      <div className="shell">
        <PaywallPanel feature="Custom reminder times" onPurchased={() => void refresh()} />
      </div>
    );
  }

  if (error && !trial) return <div className="shell"><ErrorState message={error} onRetry={() => void load()} /></div>;
  if (!trial) return <div className="shell"><LoadingState label="Opening the trial…" rows={1} /></div>;

  const ended = new Date(trial.trial_end_at).getTime() <= Date.now();
  const instructions = trial.instructions;

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>{trial.service_name}</h1>
        <Link className="muted" href="/dashboard">
          Dashboard
        </Link>
      </div>

      <div className="card">
        <Countdown endAt={trial.trial_end_at} label={trial.status === 'cancelled' ? 'cancelled' : 'left'} />
        <div className="card__meta" style={{ marginTop: 8 }}>
          Ends {formatLocalDateTime(trial.trial_end_at)} · {formatMoney(trial.charge_amount, trial.currency)}
        </div>
        <div style={{ marginTop: 10 }}>
          <span className={trial.status === 'active' ? 'chip chip--active' : trial.status === 'needs_review' ? 'chip chip--review' : 'chip'}>
            {trial.status === 'needs_review' ? 'Needs review' : trial.status}
          </span>{' '}
          <span className="chip">{trial.source === 'email' ? 'from email' : trial.source === 'paste' ? 'from pasted email' : 'added manually'}</span>
        </div>
      </div>

      {notice ? <div className="banner banner--info">{notice}</div> : null}
      {error ? <div className="banner banner--error">{error}</div> : null}

      {trial.status === 'needs_review' ? (
        <div className="banner banner--warn">
          We were not sure about the end date or the price. Confirm the details and the reminders will switch on.
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn--soft btn--sm"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await apiPatch(`/api/trials/${params.id}`, { status: 'active' });
                }, 'Confirmed — reminders are on.')
              }
            >
              Looks right — activate
            </button>
          </div>
        </div>
      ) : null}

      <div className="card">
        <h3>Cancel it</h3>
        <p className="muted">
          Open the service&apos;s cancellation page, then mark the trial cancelled so the reminders stop.
        </p>
        <div className="btn-row">
          <button type="button" className="btn" disabled={busy} onClick={openCancelPage}>
            Cancel now
          </button>
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={markCancelled}>
            Mark as cancelled
          </button>
        </div>

        {instructions?.phone || instructions?.steps?.length ? (
          <div style={{ marginTop: 16 }}>
            {instructions?.phone ? (
              <div className="card__row" style={{ marginBottom: 10 }}>
                <span>
                  <strong>Phone:</strong> {instructions.phone}
                </span>
                <CopyButton value={instructions.phone} label="Copy number" />
              </div>
            ) : null}
            {instructions?.steps?.length ? (
              <div>
                <div className="muted" style={{ marginBottom: 6 }}>
                  Steps for {instructions.service_name}
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-soft)', fontSize: 14, lineHeight: 1.7 }}>
                  {instructions.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            ) : null}
            {trial.cancellation_phone ? (
              <div className="card__row" style={{ marginTop: 12 }}>
                <span className="muted">Your saved number: {trial.cancellation_phone}</span>
                <CopyButton value={trial.cancellation_phone} />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {ended && trial.status === 'active' ? (
        <div className="card">
          <h3>Did I get charged?</h3>
          <p className="muted">This trial has ended. Tell us what happened so the list stays accurate.</p>
          <div className="btn-row">
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => reportCharge(true)}>
              Yes, I was charged
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => reportCharge(false)}>
              No charge
            </button>
          </div>
        </div>
      ) : null}

      <div className="card">
        <div className="card__row">
          <h3 style={{ margin: 0 }}>Reminders</h3>
          <span className="muted">{trial.reminders.filter((r) => r.status === 'pending').length} scheduled</span>
        </div>

        {trial.reminders.length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>No reminders for this trial.</p>
        ) : (
          <div style={{ marginTop: 10 }}>
            {trial.reminders.map((reminder) => (
              <div className="card__row" key={reminder.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                <span className="muted">
                  {formatLocalDateTime(reminder.remind_at)} · {reminder.channel}
                  {reminder.status !== 'pending' ? ` · ${reminder.status}` : ''}
                </span>
              </div>
            ))}

            {premium ? (
              <>
                <p className="muted" style={{ marginTop: 12 }}>
                  Edit the times (premium):
                </p>
                {trial.reminders
                  .filter((r) => r.status === 'pending')
                  .map((reminder) => (
                    <div className="field" key={reminder.id}>
                      <input
                        type="datetime-local"
                        value={editTimes[reminder.id] ?? reminder.remind_at.slice(0, 16)}
                        onChange={(e) => setEditTimes((prev) => ({ ...prev, [reminder.id]: e.target.value }))}
                      />
                    </div>
                  ))}
                <button type="button" className="btn btn--soft" disabled={busy} onClick={() => void saveReminderTimes()}>
                  Save reminder times
                </button>
              </>
            ) : (
              <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 12 }} onClick={() => setPaywall(true)}>
                Edit reminder times (Premium)
              </button>
            )}
          </div>
        )}
      </div>

      {trial.notes ? (
        <div className="card">
          <h3>Notes</h3>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{trial.notes}</p>
        </div>
      ) : null}
    </div>
  );
}
