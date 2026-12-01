'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiPost, ApiError } from '@/lib/api';

export default function AuthPage() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiPost<{ dev_magic_link?: string }>('/api/auth/magic-link', { email });
      setSent(true);
      setDevLink(result.dev_magic_link ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the sign-in link. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <div className="shell shell--plain" style={{ paddingTop: 40 }}>
        <div className="card">
          <div style={{ fontSize: 38 }} aria-hidden>
            📬
          </div>
          <h2>Check your inbox</h2>
          <p>
            We sent a sign-in link to <strong>{email}</strong>. It works once and expires in 15 minutes — no password
            needed.
          </p>
          {devLink ? (
            <>
              <div className="banner banner--info">
                Local development: the mail adapter is in mock mode, so open the link below to continue.
              </div>
              <a className="btn" href={devLink}>
                Open sign-in link
              </a>
            </>
          ) : null}
          <button type="button" className="btn btn--ghost btn--sm" style={{ marginTop: 10 }} onClick={() => setSent(false)}>
            Use a different email
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="shell shell--plain" style={{ paddingTop: 40 }}>
      <div className="card">
        <h2>Sign in to TrialGuard</h2>
        <p>Enter your email. We send a one-time sign-in link — there is no password to forget.</p>

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error ? <div className="banner banner--error">{error}</div> : null}
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Sending…' : 'Send sign-in link'}
          </button>
        </form>

        <p className="muted" style={{ marginTop: 16, marginBottom: 0 }}>
          New here? The account is created automatically when you use the link. <Link href="/">Back</Link>
        </p>
      </div>
    </div>
  );
}
