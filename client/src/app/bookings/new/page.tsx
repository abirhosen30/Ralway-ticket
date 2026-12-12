'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { apiFetch, ApiClientError, createIdempotencyKey } from '@/lib/api-client';

export default function NewBookingPage() {
  const [fullName, setFullName] = useState('');
  const [tripId, setTripId] = useState('');
  const [seatId, setSeatId] = useState('');
  const [idemKey, setIdemKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [confirmedRef, setConfirmedRef] = useState<string | null>(null);
  const [error, setError] = useState<{
    message: string;
    code?: string;
    isConflict?: boolean;
  } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const result = await apiFetch<{ reference: string }>('/api/v1/bookings', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          tripId: tripId.trim(),
          fromStopSequence: 0,
          toStopSequence: 1,
          seatIds: [seatId.trim()],
          passengers: [{ seatId: seatId.trim(), fullName: fullName.trim() }],
        }),
      });
      setConfirmedRef(result.reference);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const isConflict = err.problem.status === 409;
        if (!isConflict && err.problem.status !== 503) {
          setIdemKey(createIdempotencyKey());
        }
        setError({
          message: err.problem.detail,
          code: err.problem.code,
          isConflict,
        });
      } else {
        setError({ message: 'Unable to submit booking. Retry safely with the same request.' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="steps-section"
      style={{ gridTemplateColumns: 'minmax(0, 600px)', justifyContent: 'center' }}
    >
      <article className="step-card">
        <h1>Booking Review &amp; Passenger Details</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          No online payment is required in v1. Selected seats are reserved atomically
          upon submission.
        </p>

        {confirmedRef ? (
          <div role="status" className="step-card" style={{ borderColor: '#0b4f3f' }}>
            <h2>Booking Confirmed</h2>
            <p>
              Reference: <strong>{confirmedRef}</strong> (No payment required in v1)
            </p>
            <p style={{ marginTop: '0.75rem' }}>
              <Link href="/bookings">View in My Bookings →</Link>
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem' }}>
            <div className="field">
              <label htmlFor="tripId">Trip ID (UUID)</label>
              <input
                id="tripId"
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="seatId">Seat ID (UUID)</label>
              <input
                id="seatId"
                value={seatId}
                onChange={(e) => setSeatId(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="fullName">Passenger Full Name</label>
              <input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn-primary"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? 'Confirming booking...' : 'Confirm Booking'}
            </button>

            {error ? (
              <div role="alert" className="error-alert">
                <strong>{error.code ?? 'BOOKING_ERROR'}:</strong> {error.message}
                {error.isConflict && tripId ? (
                  <p style={{ marginTop: '0.5rem' }}>
                    <Link href={`/trips/${tripId}`}>Reselect seats →</Link>
                  </p>
                ) : null}
              </div>
            ) : null}
          </form>
        )}
      </article>
    </section>
  );
}
