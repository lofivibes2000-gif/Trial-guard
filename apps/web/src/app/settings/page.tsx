'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiDelete, apiDownload, apiPost, apiFetch, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import CopyButton from '@/components/CopyButton';
import NotificationToggle from '@/components/NotificationToggle';
import { ErrorState, LoadingState } from '@/components/States';

export default function SettingsPage() {
  const { user, status, premium, refresh, signOut } = useSession();
  const router = useRouter();

  const [settings, setSettings] = useState<{
    profile: { email: string; forwarding_address: string; premium_status: string; created_at: string | null };
    subscription: { premium: boolean; plan: string | null; expiresAt: string | null };
    forwarding_domain: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<typeof settings>('/api/settings');
      setSettings(data);
    } catch {
      setError('We could not load your settings.');
    }
  }, []);

  useEffect(() => {
    if (status === 'ready' && !user) router.replace('/auth');
  }, [status, user, router]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const restore = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiPost<{ restored: boolean }>('/api/subscriptions/restore');
      setNotice(result.restored ? 'Purchase restored.' : 'No previous purchase found.');
      await refresh();
      await load();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiDownload('/api/account/export.csv', 'trialguard-trials.csv');
      setNotice('CSV downloaded.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The export failed.');
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    setBusy(true);
    try {
      await apiDelete('/api/account');
      await signOut();
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The account could not be deleted.');
      setBusy(false);
    }
  };

  if (error && !settings) return <div className="shell"><ErrorState message={error} onRetry={() => void load()} /></div>;
  if (!settings) return <div className="shell"><LoadingState label="Loading your settings…" rows={2} /></div>;

  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Settings</h1>
      </div>

      {notice ? <div className="banner banner--info">{notice}</div> : null}
      {error ? <div className="banner banner--error">{error}</div> : null}

      <div className="section-label">Profile</div>
      <div className="list">
        <div className="list__item">
          <span>Email</span>
          <span className="list__value">{settings.profile.email}</span>
        </div>
        <div className="list__item">
          <span>Member since</span>
          <span className="list__value">
            {settings.profile.created_at ? new Date(settings.profile.created_at).toLocaleDateString() : '—'}
          </span>
        </div>
      </div>

      <div className="section-label">Notifications</div>
      <div className="list">
        <div className="list__item">
          <span>Push reminders</span>
          <NotificationToggle />
        </div>
      </div>

      <div className="section-label">Email forwarding</div>
      <div className="list">
        <div className="list__item">
          <span>Your address</span>
          <span className="list__value">{settings.profile.forwarding_address}</span>
        </div>
        <div className="list__item">
          <span />
          <CopyButton value={settings.profile.forwarding_address} label="Copy address" />
        </div>
        <Link className="list__item" href="/settings/forwarding">
          <span>How to forward emails</span>
          <span className="list__chevron">›</span>
        </Link>
      </div>

      <div className="section-label">Plan</div>
      <div className="list">
        <div className="list__item">
          <span>TrialGuard</span>
          <span className="list__value">
            {premium ? (
              <span className="chip chip--premium">Premium · {settings.subscription.plan ?? 'active'}</span>
            ) : (
              <span className="chip">Free · 3 active trials</span>
            )}
          </span>
        </div>
        {premium ? (
          <div className="list__item">
            <span />
            <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void restore()}>
              Restore purchases
            </button>
          </div>
        ) : (
          <Link className="list__item" href="/paywall">
            <span>Upgrade to Premium</span>
            <span className="list__chevron">›</span>
          </Link>
        )}
        <Link className="list__item" href="/settings/subscription">
          <span>Subscription details</span>
          <span className="list__chevron">›</span>
        </Link>
      </div>

      <div className="section-label">Your data</div>
      <div className="list">
        <div className="list__item">
          <span>Export trials (CSV)</span>
          <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void exportCsv()}>
            Download
          </button>
        </div>
        <Link className="list__item" href="/settings/privacy">
          <span>Privacy policy</span>
          <span className="list__chevron">›</span>
        </Link>
        <Link className="list__item" href="/settings/terms">
          <span>Terms of service</span>
          <span className="list__chevron">›</span>
        </Link>
        <div className="list__item">
          <span>Virtual cards</span>
          <span className="list__value">Coming soon</span>
        </div>
      </div>

      <div className="section-label">Danger zone</div>
      <div className="card">
        <h3>Delete account</h3>
        <p className="muted">
          This removes your account, every trial, every reminder and every forwarded email record. It cannot be undone.
        </p>
        {confirmDelete ? (
          <div className="btn-row">
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void deleteAccount()}>
              {busy ? 'Deleting…' : 'Yes, delete everything'}
            </button>
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
              Keep my account
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn--danger" onClick={() => setConfirmDelete(true)}>
            Delete account
          </button>
        )}
      </div>
    </div>
  );
}
