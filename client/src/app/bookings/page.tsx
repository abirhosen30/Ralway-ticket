import Link from 'next/link';

export default function BookingsPage() {
  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>My Bookings</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Signed-in passengers can view their booking history, PNR references, and
          no-refund cancellations here once connected to the live API.
        </p>
        <p>
          <Link href="/">Search scheduled trains →</Link>
        </p>
      </article>
    </section>
  );
}
