'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { InteractiveSeatMap, type SeatMapCoach } from './InteractiveSeatMap';

interface SeatMapResponse {
  readonly coaches: readonly SeatMapCoach[];
}

export function TripSeatMapClient({ tripId }: { readonly tripId: string }) {
  const [coaches, setCoaches] = useState<readonly SeatMapCoach[]>([]);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<SeatMapResponse>(`/api/v1/trips/${tripId}/seats`)
      .then((res) => {
        if (active) setCoaches(res.coaches ?? []);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.problem.detail
            : 'Unable to load trip seat map.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [tripId]);

  if (loading) {
    return <p role="status">Loading advisory seat map...</p>;
  }

  if (error) {
    return (
      <div role="alert" className="alert-error">
        {error}
      </div>
    );
  }

  return (
    <div>
      <InteractiveSeatMap coaches={coaches} onSelectionChange={setSelectedIds} />
      {selectedIds.length > 0 && (
        <div style={{ marginTop: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <span>
            Selected seats: <strong>{selectedIds.length}</strong>
          </span>
          <Link
            href={`/bookings/new?tripId=${encodeURIComponent(tripId)}&seatId=${encodeURIComponent(selectedIds[0] ?? '')}`}
            className="btn-primary"
          >
            Continue to Booking →
          </Link>
        </div>
      )}
    </div>
  );
}
