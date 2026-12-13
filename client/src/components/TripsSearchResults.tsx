'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { formatDhakaDateTime } from '@/lib/format';

interface TripSearchItem {
  readonly id: string;
  readonly trainCode: string;
  readonly trainName: string;
  readonly serviceDateDhaka: string;
  readonly departureAtUtc: string;
  readonly capacity: number;
  readonly availableSeatCount: number;
}

export function TripsSearchResults({
  originStationId,
  destinationStationId,
  serviceDateDhaka,
}: {
  readonly originStationId: string;
  readonly destinationStationId: string;
  readonly serviceDateDhaka: string;
}) {
  const [trips, setTrips] = useState<readonly TripSearchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const qs = new URLSearchParams({
      originStationId,
      destinationStationId,
      serviceDateDhaka,
    });

    apiFetch<{ readonly data: readonly TripSearchItem[] }>(`/api/v1/trips?${qs.toString()}`)
      .then((res) => {
        if (active) setTrips(res.data ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.problem.detail
            : 'Unable to load scheduled trips.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [originStationId, destinationStationId, serviceDateDhaka]);

  if (loading) {
    return <p role="status">Searching scheduled trips...</p>;
  }

  if (error) {
    return (
      <div role="alert" className="alert-error">
        {error}
      </div>
    );
  }

  if (trips.length === 0) {
    return <p role="status">No bookable trips found for this route and date.</p>;
  }

  return (
    <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.75rem' }}>
      {trips.map((trip) => (
        <li
          key={trip.id}
          style={{
            border: '1px solid #d7e1dc',
            borderRadius: '10px',
            padding: '0.9rem 1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <strong>
              {trip.trainName} ({trip.trainCode})
            </strong>
            <div style={{ fontSize: '0.9rem', color: '#4b5c56' }}>
              Departs: {formatDhakaDateTime(trip.departureAtUtc)} · Advisory available:{' '}
              {trip.availableSeatCount} / {trip.capacity}
            </div>
          </div>
          <Link href={`/trips/${trip.id}`} className="btn-primary">
            Select Seats →
          </Link>
        </li>
      ))}
    </ul>
  );
}
