'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  apiFetch,
  ApiClientError,
  createIdempotencyKey,
} from '@/lib/api-client';
import { formatBdtFromPoisha, formatDhakaDateTime } from '@/lib/format';

interface BookingDetail {
  readonly id: string;
  readonly reference: string;
  readonly status: 'held' | 'confirmed' | 'cancelled' | 'expired';
  readonly totalPoisha: number;
  readonly paymentRequired: false;
  readonly cancelledAtUtc: string | null;
  readonly cancellationReason: string | null;
  readonly snapshot: {
    readonly trainCode: string;
    readonly trainName: string;
    readonly originStationCode: string;
    readonly destinationStationCode: string;
    readonly departureAtUtc: string;
  };
  readonly passengers: readonly {
    readonly id: string;
    readonly seatLabelSnapshot: string;
    readonly coachCodeSnapshot: string;
    readonly farePoisha: number;
    readonly fullName: string;
    readonly status: 'active' | 'cancelled';
  }[];
}

export default function BookingDetailPage() {
  const params = useParams<{ bookingId: string }>();
  const bookingId = params?.bookingId ?? '';

  const [booking, setBooking] = useState<BookingDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId) return;
    let active = true;
    apiFetch<BookingDetail>(`/api/v1/bookings/${bookingId}`)
      .then((res) => {
        if (active) setBooking(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load booking.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bookingId]);

  async function handleCancelBooking() {
    if (!booking) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await apiFetch<BookingDetail & { readonly refundIssued?: boolean }>(
        `/api/v1/bookings/${booking.id}/cancel`,
        {
          method: 'POST',
          headers: {
            'Idempotency-Key': createIdempotencyKey(),
          },
          body: JSON.stringify({
            reason: reason.trim() || undefined,
          }),
        },
      );
      setBooking(updated);
      setConfirmOpen(false);
      setCancelMessage(
        'Booking cancelled and seats released immediately. No monetary refund is issued in v1.',
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.problem.detail);
      } else {
        setError(err instanceof Error ? err.message : 'Cancellation failed.');
      }
    } finally {
      setCancelling(false);
    }
  }

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <p style={{ marginBottom: '0.75rem' }}>
          <Link href="/bookings">← Back to My Bookings</Link>
        </p>

        {loading && <p role="status">Loading booking details...</p>}

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {cancelMessage && (
          <div
            role="status"
            style={{
              background: '#eef7f2',
              border: '1px solid #8ec2a7',
              borderRadius: '8px',
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
            }}
          >
            {cancelMessage}
          </div>
        )}

        {booking && (
          <>
            <h1>PNR {booking.reference}</h1>
            <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
              Status: <strong style={{ textTransform: 'uppercase' }}>{booking.status}</strong> ·{' '}
              {booking.snapshot.trainCode} {booking.snapshot.trainName} (
              {booking.snapshot.originStationCode} →{' '}
              {booking.snapshot.destinationStationCode}) ·{' '}
              {formatDhakaDateTime(booking.snapshot.departureAtUtc)}
            </p>

            <p style={{ marginBottom: '1rem' }}>
              Total Recorded Fare:{' '}
              <strong>{formatBdtFromPoisha(booking.totalPoisha)}</strong>{' '}
              <span style={{ color: '#4b5c56' }}>(No online payment in v1)</span>
            </p>

            <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>Passengers & Seats</h2>
            <ul style={{ paddingLeft: '1.25rem', marginBottom: '1.25rem' }}>
              {booking.passengers.map((p) => (
                <li key={p.id}>
                  {p.fullName} — Coach {p.coachCodeSnapshot}, Seat {p.seatLabelSnapshot} (
                  {formatBdtFromPoisha(p.farePoisha)}) · {p.status}
                </li>
              ))}
            </ul>

            {booking.status !== 'cancelled' && booking.status !== 'expired' && (
              <div>
                {!confirmOpen ? (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setConfirmOpen(true)}
                  >
                    Cancel Booking
                  </button>
                ) : (
                  <div
                    role="dialog"
                    aria-label="Confirm booking cancellation"
                    style={{
                      border: '1px solid #d7e1dc',
                      borderRadius: '10px',
                      padding: '1rem',
                      background: '#fafcfb',
                    }}
                  >
                    <p style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
                      Confirm No-Refund Cancellation
                    </p>
                    <p style={{ color: '#4b5c56', fontSize: '0.92rem', marginBottom: '0.75rem' }}>
                      Cancelling releases your seats immediately. No monetary refund is
                      issued in v1 (`refundIssued: false`).
                    </p>
                    <label htmlFor="cancel-reason" style={{ display: 'block', marginBottom: '0.35rem' }}>
                      Reason (optional)
                    </label>
                    <input
                      id="cancel-reason"
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={200}
                      style={{ width: '100%', maxWidth: '420px', marginBottom: '0.75rem' }}
                    />
                    <div style={{ display: 'flex', gap: '0.75rem' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={cancelling}
                        onClick={() => void handleCancelBooking()}
                      >
                        {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                      </button>
                      <button
                        type="button"
                        disabled={cancelling}
                        onClick={() => setConfirmOpen(false)}
                      >
                        Keep Booking
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </article>
    </section>
  );
}
