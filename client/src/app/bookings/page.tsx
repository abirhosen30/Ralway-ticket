'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { formatBdtFromPoisha, formatDhakaDateTime } from '@/lib/format';

interface BookingSummary {
  readonly id: string;
  readonly reference: string;
  readonly status: 'held' | 'confirmed' | 'cancelled' | 'expired';
  readonly totalPoisha: number;
  readonly snapshot: {
    readonly trainCode: string;
    readonly trainName: string;
    readonly originStationCode: string;
    readonly destinationStationCode: string;
    readonly departureAtUtc: string;
  };
  readonly passengers: readonly { readonly id: string }[];
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<readonly BookingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ readonly items?: BookingSummary[] } | BookingSummary[]>(
      '/api/v1/bookings?limit=20',
    )
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : (res.items ?? []);
        setBookings(list);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.problem.status === 401) {
          setError('Please sign in to view your bookings.');
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load bookings.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <h1>My Bookings</h1>
          <Link href="/" className="btn-primary" style={{ textDecoration: 'none', padding: '0.55rem 0.9rem', borderRadius: '8px' }}>
            Search Trains
          </Link>
        </div>

        {loading && <p role="status">Loading your bookings...</p>}

        {error && (
          <div className="alert-error" role="alert" style={{ marginTop: '1rem' }}>
            <p>{error}</p>
            {error.includes('sign in') && (
              <p style={{ marginTop: '0.5rem' }}>
                <Link href="/auth/login">Sign in →</Link>
              </p>
            )}
          </div>
        )}

        {!loading && !error && bookings.length === 0 && (
          <p style={{ color: '#4b5c56', marginTop: '1rem' }}>
            You have no bookings yet. <Link href="/">Search scheduled trains →</Link>
          </p>
        )}

        {!loading && !error && bookings.length > 0 && (
          <div style={{ display: 'grid', gap: '0.75rem', marginTop: '1rem' }}>
            {bookings.map((booking) => (
              <div
                key={booking.id}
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
                  <strong>PNR {booking.reference}</strong> ·{' '}
                  <span style={{ textTransform: 'uppercase', fontSize: '0.85rem' }}>
                    {booking.status}
                  </span>
                  <div style={{ color: '#4b5c56', fontSize: '0.92rem', marginTop: '0.25rem' }}>
                    {booking.snapshot.trainCode} {booking.snapshot.trainName} (
                    {booking.snapshot.originStationCode} →{' '}
                    {booking.snapshot.destinationStationCode}) ·{' '}
                    {formatDhakaDateTime(booking.snapshot.departureAtUtc)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 600 }}>
                    {formatBdtFromPoisha(booking.totalPoisha)}
                  </div>
                  <Link href={`/bookings/${booking.id}`} style={{ fontSize: '0.9rem' }}>
                    View Details →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </article>
    </section>
  );
}
