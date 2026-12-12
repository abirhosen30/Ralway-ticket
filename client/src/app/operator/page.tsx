import Link from 'next/link';

export default function OperatorConsolePage() {
  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Operator Staff Console</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Scoped strictly to your assigned <code>operatorId</code> from{' '}
          <code>operator_memberships</code> (ADR-0006). Manage stations, routes, trains
          (100-seat data capacity), schedules, and bounded operational reports.
        </p>
        <p>
          <Link href="/trips">View Public Schedule Search →</Link>
        </p>
      </article>
    </section>
  );
}
