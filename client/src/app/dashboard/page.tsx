import Link from 'next/link';
import { JourneySearchForm } from '@/components/JourneySearchForm';

export default function PassengerDashboardPage() {
  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Passenger Dashboard</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Search upcoming departures, review confirmed bookings, or manage your profile.
        </p>
        <JourneySearchForm />
        <div style={{ display: 'flex', gap: '1.25rem', marginTop: '1.25rem' }}>
          <Link href="/bookings">My Bookings</Link>
          <Link href="/bookings/new">New Booking</Link>
        </div>
      </article>
    </section>
  );
}
