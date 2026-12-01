'use client';

import { useEffect, useState } from 'react';
import { apiFetch, apiPost } from '@/lib/api';

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) view[i] = raw.charCodeAt(i);
  return buffer;
}

const LABELS: Record<string, string> = {
  granted: 'On',
  denied: 'Blocked',
  default: 'Not asked yet',
  unsupported: 'Not supported by this browser',
};

/** Notification permission status + the button that turns reminders on. */
export default function NotificationToggle() {
  const [permission, setPermission] = useState<string>('default');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof Notification === 'undefined') {
      setPermission('unsupported');
      return;
    }
    setPermission(Notification.permission);
  }, []);

  const enable = async () => {
    if (typeof Notification === 'undefined') {
      setMessage('This browser does not support notifications.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') {
        setMessage('Notifications stay off. You can change that in your browser settings.');
        return;
      }
      const config = await apiFetch<{ vapid_public_key: string | null }>('/api/push/config');
      if (!config.vapid_public_key) {
        setMessage('Notifications are on. This server runs in mock push mode, so reminders are logged instead of delivered.');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.vapid_public_key),
      });
      await apiPost('/api/push/subscribe', {
        endpoint: subscription.endpoint,
        keys: subscription.toJSON().keys,
      });
      setMessage('Notifications are on. We will remind you before each trial ends.');
    } catch {
      setMessage('Notifications are on, but the subscription could not be registered.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="list__value">
        {LABELS[permission] ?? permission}
        {permission === 'granted' ? (
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 8 }} onClick={() => void enable()}>
            Re-check
          </button>
        ) : null}
      </div>
      {permission !== 'granted' && permission !== 'unsupported' ? (
        <button type="button" className="btn btn--soft btn--sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => void enable()}>
          {busy ? 'Asking…' : 'Turn on notifications'}
        </button>
      ) : null}
      {message ? <p className="muted" style={{ margin: '8px 0 0' }}>{message}</p> : null}
    </div>
  );
}
