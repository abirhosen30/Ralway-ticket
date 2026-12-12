'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';

interface BookingsSummaryReport {
  readonly fromDateDhaka: string;
  readonly toDateDhaka: string;
  readonly totalBookings: number;
  readonly confirmedBookings: number;
  readonly cancelledBookings: number;
  readonly occupancyRate: number | null;
}

export default function OperatorConsolePage() {
  const [fromDateDhaka, setFromDateDhaka] = useState('2026-12-01');
  const [toDateDhaka, setToDateDhaka] = useState('2026-12-10');
  const [report, setReport] = useState<BookingsSummaryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRunReport(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ fromDateDhaka, toDateDhaka });
      const data = await apiFetch<BookingsSummaryReport>(
        `/api/v1/reports/bookings-summary?${qs.toString()}`,
      );
      setReport(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.problem.detail);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load operator report.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="steps-section" style={{ gridTemplateColumns: '1fr' }}>
      <article className="step-card">
        <h1>Operator Staff Console</h1>
        <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>
          Scoped strictly to your assigned <code>operatorId</code> from{' '}
          <code>operator_memberships</code> (ADR-0006). Operational summary queries are
          bounded to at most 31 Dhaka calendar days.
        </p>

        <form
          onSubmit={(e) => void handleRunReport(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end', marginBottom: '1rem' }}
        >
          <div>
            <label htmlFor="from-date" style={{ display: 'block', fontSize: '0.88rem' }}>
              From (Asia/Dhaka)
            </label>
            <input
              id="from-date"
              type="date"
              value={fromDateDhaka}
              onChange={(e) => setFromDateDhaka(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="to-date" style={{ display: 'block', fontSize: '0.88rem' }}>
              To (Asia/Dhaka)
            </label>
            <input
              id="to-date"
              type="date"
              value={toDateDhaka}
              onChange={(e) => setToDateDhaka(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Loading...' : 'Load Bookings Summary'}
          </button>
        </form>

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        {report && (
          <div
            style={{
              border: '1px solid #d7e1dc',
              borderRadius: '10px',
              padding: '0.9rem 1rem',
              marginBottom: '1rem',
            }}
          >
            <strong>
              Summary ({report.fromDateDhaka} → {report.toDateDhaka})
            </strong>
            <ul style={{ paddingLeft: '1.25rem', marginTop: '0.5rem' }}>
              <li>Total bookings: {report.totalBookings}</li>
              <li>Confirmed: {report.confirmedBookings}</li>
              <li>Cancelled: {report.cancelledBookings}</li>
              <li>
                Occupancy rate:{' '}
                {report.occupancyRate === null ? 'N/A (TODO Q-010)' : `${report.occupancyRate}%`}
              </li>
            </ul>
          </div>
        )}

        <p>
          <Link href="/trips">View Public Schedule Search →</Link>
        </p>
      </article>
    </section>
  );
}
