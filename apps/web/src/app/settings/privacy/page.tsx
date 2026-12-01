import Link from 'next/link';

export default function PrivacyPage() {
  return (
    <div className="shell legal">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Privacy policy</h1>
        <Link className="muted" href="/settings">
          Settings
        </Link>
      </div>

      <div className="card">
        <h3>What we store</h3>
        <p>Your email address, the trials you add (service, end time, amount, currency, your notes) and the reminders we
          schedule for you.</p>

        <h3>Forwarded email</h3>
        <p>When you forward a trial email to your TrialGuard address we store the extracted fields (service, end date,
          amount, currency, cancellation link), a short snippet of the message and how confident the parser was. We do not
          store the full email body.</p>

        <h3>What we never do</h3>
        <p>We never connect to your bank accounts, we never read your inbox, we never store passwords or card details, and
          we do not sell your data.</p>

        <h3>Your choices</h3>
        <p>You can export everything we hold as a CSV, and you can delete your account and all of its data from Settings.
          Deletion is permanent.</p>

        <h3>Contact</h3>
        <p>Questions? Write to privacy@trialguard.app.</p>
      </div>
    </div>
  );
}
