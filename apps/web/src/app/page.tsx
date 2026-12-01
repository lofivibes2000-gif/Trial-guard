import Link from 'next/link';

export default function LandingPage() {
  return (
    <div className="shell shell--plain" style={{ paddingTop: 40 }}>
      <div className="card" style={{ padding: 28 }}>
        <div style={{ fontSize: 40, marginBottom: 10 }} aria-hidden>
          🛡️
        </div>
        <h1 style={{ fontSize: 30, letterSpacing: '-0.03em', margin: '0 0 10px', lineHeight: 1.15 }}>
          Never get
          <br />
          surprise-charged again.
        </h1>
        <p className="lede">
          Add a free trial in under 20 seconds. TrialGuard counts down to the end, reminds you before the charge, and
          gets you to the cancel button in one tap.
        </p>

        <div style={{ marginTop: 22 }}>
          <Link className="btn" href="/onboarding">
            Get started
          </Link>
          <Link className="btn btn--ghost" href="/auth" style={{ marginTop: 10 }}>
            I already have an account
          </Link>
        </div>
      </div>

      <div className="card card--flat">
        <h3>1 · Add the trial</h3>
        <p style={{ marginBottom: 0 }}>Type the service and the end date — or forward the confirmation email to your
          private TrialGuard address and we read it for you.</p>
      </div>
      <div className="card card--flat">
        <h3>2 · Get reminded</h3>
        <p style={{ marginBottom: 0 }}>Push reminders land 3 days before, 1 day before, 2 hours before and the moment
          the trial ends.</p>
      </div>
      <div className="card card--flat">
        <h3>3 · Cancel in one tap</h3>
        <p style={{ marginBottom: 0 }}>Open the service&apos;s cancel page from inside the app, mark it cancelled, and
          every future reminder stops.</p>
      </div>

      <p className="muted center" style={{ marginTop: 24 }}>
        No bank connections. No card details. No passwords.
      </p>
    </div>
  );
}
