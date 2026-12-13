import Link from 'next/link';
import { TripSeatMapClient } from '@/components/TripSeatMapClient';

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <p style={{ marginBottom: '0.75rem' }}>
          <Link href="/trips">← Back to search results</Link>
        </p>
        <h1>Trip {tripId} — Advisory Seat Map</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Seat availability is advisory until booking submission. No online payment is
          required in v1.
        </p>
        <TripSeatMapClient tripId={tripId} />
      </article>
    </section>
  );
}
