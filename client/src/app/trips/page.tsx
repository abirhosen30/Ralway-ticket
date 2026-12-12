import Link from 'next/link';

export default function TripsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <TripsContent searchParams={searchParams} />;
}

async function TripsContent({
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
          <p>
            Search: <strong>{origin}</strong> to <strong>{destination}</strong> on{' '}
            <strong>{date}</strong> (Asia/Dhaka). Live results connect once the backend
            scheduling API is deployed and running.
          </p>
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
