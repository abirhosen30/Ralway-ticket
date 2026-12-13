'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import {
  OperatorCatalogPanels,
  type RouteItem,
  type TrainItem,
} from '@/components/OperatorCatalogPanels';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { formatDhakaDateTime } from '@/lib/format';

interface BookingsSummaryReport {
  readonly fromDateDhaka: string;
  readonly toDateDhaka: string;
  readonly totalBookings: number;
  readonly confirmedBookings: number;
  readonly cancelledBookings: number;
  readonly occupancyRate: number | null;
}

interface StationItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly city: string;
  readonly status: string;
}

interface StaffTripItem {
  readonly id: string;
  readonly trainCode: string;
  readonly trainName: string;
  readonly serviceDateDhaka: string;
  readonly departureAtUtc: string;
  readonly status: string;
}

export default function OperatorConsolePage() {
  const [fromDateDhaka, setFromDateDhaka] = useState('2026-12-01');
  const [toDateDhaka, setToDateDhaka] = useState('2026-12-10');
  const [report, setReport] = useState<BookingsSummaryReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stations, setStations] = useState<readonly StationItem[]>([]);
  const [trains, setTrains] = useState<readonly TrainItem[]>([]);
  const [routes, setRoutes] = useState<readonly RouteItem[]>([]);
  const [trips, setTrips] = useState<readonly StaffTripItem[]>([]);
  const [stationCode, setStationCode] = useState('');
  const [stationName, setStationName] = useState('');
  const [stationCity, setStationCity] = useState('');
  const [catalogMsg, setCatalogMsg] = useState<string | null>(null);
  const [catalogErr, setCatalogErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ readonly data: readonly StationItem[] }>('/api/v1/stations?limit=50'),
      apiFetch<{ readonly data: readonly TrainItem[] }>('/api/v1/trains?limit=50'),
      apiFetch<{ readonly data: readonly RouteItem[] }>('/api/v1/routes?limit=50'),
      apiFetch<{ readonly data: readonly StaffTripItem[] }>('/api/v1/staff/trips?limit=20'),
    ])
      .then(([stRes, trnRes, rtRes, trRes]) => {
        if (!active) return;
        setStations(stRes.data ?? []);
        setTrains(trnRes.data ?? []);
        setRoutes(rtRes.data ?? []);
        setTrips(trRes.data ?? []);
      })
      .catch(() => {
        // Handled when operator interacts or is unauthenticated
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateStation(event: FormEvent) {
    event.preventDefault();
    setCatalogMsg(null);
    setCatalogErr(null);
    try {
      const created = await apiFetch<StationItem>('/api/v1/stations', {
        method: 'POST',
        body: JSON.stringify({
          code: stationCode.trim(),
          name: stationName.trim(),
          city: stationCity.trim(),
        }),
      });
      setStations((prev) => [...prev, created]);
      setStationCode('');
      setStationName('');
      setStationCity('');
      setCatalogMsg(`Station ${created.code} created.`);
    } catch (err) {
      setCatalogErr(
        err instanceof ApiClientError ? err.problem.detail : 'Unable to create station.',
      );
    }
  }

  async function handlePublishTrip(tripId: string) {
    setCatalogMsg(null);
    setCatalogErr(null);
    try {
      const updated = await apiFetch<StaffTripItem>(`/api/v1/trips/${tripId}/publish`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setTrips((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
      setCatalogMsg(`Trip ${updated.trainCode} (${updated.serviceDateDhaka}) published.`);
    } catch (err) {
      setCatalogErr(
        err instanceof ApiClientError ? err.problem.detail : 'Unable to publish trip.',
      );
    }
  }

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

        <h2 style={{ fontSize: '1.05rem', marginTop: '1.25rem', marginBottom: '0.5rem' }}>
          Stations ({stations.length})
        </h2>
        <form
          onSubmit={(e) => void handleCreateStation(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end', marginBottom: '0.75rem' }}
        >
          <div>
            <label htmlFor="station-code" style={{ display: 'block', fontSize: '0.88rem' }}>
              Code
            </label>
            <input
              id="station-code"
              type="text"
              value={stationCode}
              onChange={(e) => setStationCode(e.target.value)}
              placeholder="DAC"
              required
            />
          </div>
          <div>
            <label htmlFor="station-name" style={{ display: 'block', fontSize: '0.88rem' }}>
              Name
            </label>
            <input
              id="station-name"
              type="text"
              value={stationName}
              onChange={(e) => setStationName(e.target.value)}
              placeholder="Kamalapur"
              required
            />
          </div>
          <div>
            <label htmlFor="station-city" style={{ display: 'block', fontSize: '0.88rem' }}>
              City
            </label>
            <input
              id="station-city"
              type="text"
              value={stationCity}
              onChange={(e) => setStationCity(e.target.value)}
              placeholder="Dhaka"
              required
            />
          </div>
          <button type="submit" className="btn-primary">
            Add Station
          </button>
        </form>

        {catalogMsg && (
          <div role="status" style={{ color: '#14532d', marginBottom: '0.75rem' }}>
            {catalogMsg}
          </div>
        )}
        {catalogErr && (
          <div className="alert-error" role="alert" style={{ marginBottom: '0.75rem' }}>
            {catalogErr}
          </div>
        )}

        {stations.length > 0 && (
          <ul style={{ paddingLeft: '1.25rem', marginBottom: '1rem' }}>
            {stations.map((s) => (
              <li key={s.id}>
                <code>{s.code}</code> — {s.name} ({s.city}) [{s.status}] [<code>{s.id}</code>]
              </li>
            ))}
          </ul>
        )}

        <OperatorCatalogPanels
          trains={trains}
          routes={routes}
          onTrainCreated={(t) => setTrains((prev) => [...prev, t])}
          onRouteCreated={(r) => setRoutes((prev) => [...prev, r])}
          onTripCreated={() => {
            void apiFetch<{ readonly data: readonly StaffTripItem[] }>('/api/v1/staff/trips?limit=20')
              .then((res) => setTrips(res.data ?? []))
              .catch(() => undefined);
          }}
        />

        <h2 style={{ fontSize: '1.05rem', marginTop: '1.25rem', marginBottom: '0.5rem' }}>
          Scheduled Trips ({trips.length})
        </h2>
        {trips.length === 0 ? (
          <p style={{ color: '#4b5c56', marginBottom: '1rem' }}>No operator trips loaded.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.5rem', marginBottom: '1rem' }}>
            {trips.map((trip) => (
              <li
                key={trip.id}
                style={{
                  border: '1px solid #d7e1dc',
                  borderRadius: '8px',
                  padding: '0.65rem 0.9rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <span>
                  <strong>{trip.trainName}</strong> ({trip.trainCode}) ·{' '}
                  {formatDhakaDateTime(trip.departureAtUtc)} · <code>{trip.status}</code>
                </span>
                {trip.status === 'draft' && (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handlePublishTrip(trip.id)}
                  >
                    Publish
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        <p>
          <Link href="/trips">View Public Schedule Search →</Link>
        </p>
      </article>
    </section>
  );
}
