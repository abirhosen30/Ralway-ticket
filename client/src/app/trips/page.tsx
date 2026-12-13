import Link from 'next/link';
import { TripsSearchResults } from '@/components/TripsSearchResults';

export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const origin = typeof params['originStationId'] === 'string' ? params['originStationId'] : '';
  const destination =
    typeof params['destinationStationId'] === 'string' ? params['destinationStationId'] : '';
  const date =
    typeof params['serviceDateDhaka'] === 'string' ? params['serviceDateDhaka'] : '';

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Scheduled Trips</h1>
        {origin && destination && date ? (
          <div style={{ marginTop: '0.75rem' }}>
            <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
              Date: <strong>{date}</strong> (Asia/Dhaka)
            </p>
            <TripsSearchResults
              originStationId={origin}
              destinationStationId={destination}
              serviceDateDhaka={date}
            />
          </div>
        ) : (
          <p>Select an origin, destination, and Dhaka travel date to view available trips.</p>
        )}
        <p style={{ marginTop: '1rem' }}>
          <Link href="/">← Modify search</Link>
        </p>
      </article>
    </section>
  );
}
