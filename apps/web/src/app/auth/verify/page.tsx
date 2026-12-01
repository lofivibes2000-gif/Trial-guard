'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiPost, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

function VerifyInner() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token');
  const { refresh } = useSession();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    apiPost('/api/auth/verify', { token })
      .then(async () => {
        // Pick up the new session before the dashboard asks for it.
        await refresh();
        router.replace('/dashboard');
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'That sign-in link did not work.'));
  }, [token, router, refresh]);

  return (
    <div className="shell shell--plain" style={{ paddingTop: 40 }}>
      <div className="card center">
        {error ? (
          <>
            <div style={{ fontSize: 36 }} aria-hidden>
              🔒
            </div>
            <h2>That link did not work</h2>
            <p>{error}</p>
            <Link className="btn" href="/auth">
              Request a new link
            </Link>
          </>
        ) : (
          <>
            <div aria-hidden style={{ fontSize: 32 }}>
              ⏳
            </div>
            <h2>Signing you in…</h2>
            <p>One moment.</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function AuthVerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="shell shell--plain" style={{ paddingTop: 40 }}>
          <div className="card center">
            <h2>Signing you in…</h2>
          </div>
        </div>
      }
    >
      <VerifyInner />
    </Suspense>
  );
}
