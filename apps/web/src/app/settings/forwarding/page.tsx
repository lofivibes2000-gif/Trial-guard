import Link from 'next/link';

export default function ForwardingSetupPage() {
  return (
    <div className="shell">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Email forwarding</h1>
        <Link className="muted" href="/settings">
          Settings
        </Link>
      </div>

      <div className="card">
        <h3>Forward the trial email to us</h3>
        <ol style={{ paddingLeft: 18, color: 'var(--ink-soft)', lineHeight: 1.8 }}>
          <li>Open the confirmation email from the service (Netflix, Spotify, Adobe…).</li>
          <li>Forward it to your personal TrialGuard address — it is in Settings above.</li>
          <li>
            We read the service, the end date and the price, then set the countdown for you.
          </li>
        </ol>
        <p className="muted">
          Your address is private to your account. Forwarded emails are never read by anyone else, and only the extracted
          details plus a short snippet are stored — never the full message.
        </p>
      </div>

      <div className="card">
        <h3>No forwarding handy?</h3>
        <p className="muted" style={{ marginBottom: 0 }}>
          Paste the email text on the add screen and we will read it the same way.
        </p>
        <Link className="btn btn--soft" href="/add">
          Add a trial
        </Link>
      </div>
    </div>
  );
}
