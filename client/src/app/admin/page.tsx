import Link from 'next/link';

export default function AdminConsolePage() {
  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Platform Admin Console</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Manage railway operators, staff memberships, user roles (with last-admin
          protection), and immutable <code>audit_events</code> (FR-010, FR-011).
        </p>
        <p>
          <Link href="/operator">Open Operator Console →</Link>
        </p>
      </article>
    </section>
  );
}
