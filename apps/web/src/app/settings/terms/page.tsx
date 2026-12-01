import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="shell legal">
      <div className="topbar" style={{ padding: '4px 0 12px' }}>
        <h1>Terms of service</h1>
        <Link className="muted" href="/settings">
          Settings
        </Link>
      </div>

      <div className="card">
        <h3>What TrialGuard is</h3>
        <p>TrialGuard is a reminder tool. We help you remember the free trials you started and point you at the
          cancellation page of the service you are using.</p>

        <h3>What we are not</h3>
        <p>TrialGuard is not a bank, not a card issuer and not a subscription manager. We never cancel anything on your
          behalf — you confirm the cancellation with the service, and we stop the reminders.</p>

        <h3>Accuracy</h3>
        <p>The end date, the price and the cancellation steps we show come from the email you forwarded or from you. We
          do our best, but we cannot guarantee that a service has not changed its own billing dates. Always confirm with
          the service before the trial ends.</p>

        <h3>Premium</h3>
        <p>Premium is billed monthly or yearly and can be cancelled at any time. If you cancel, reminders keep working
          until the end of the paid period.</p>

        <h3>Liability</h3>
        <p>TrialGuard is provided as is. We are not responsible for charges that a service bills after you ignored our
          reminders.</p>
      </div>
    </div>
  );
}
