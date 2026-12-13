'use client';

import { FormEvent, useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';

export interface TrainItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly configuredSeatCount: number;
  readonly status: string;
}

export interface RouteItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: string;
}

export function OperatorCatalogPanels({
  trains,
  routes,
  onTrainCreated,
  onRouteCreated,
  onTripCreated,
}: {
  readonly trains: readonly TrainItem[];
  readonly routes: readonly RouteItem[];
  readonly onTrainCreated: (train: TrainItem) => void;
  readonly onRouteCreated: (route: RouteItem) => void;
  readonly onTripCreated: () => void;
}) {
  const [trainCode, setTrainCode] = useState('');
  const [trainName, setTrainName] = useState('');
  const [seatCount, setSeatCount] = useState('100');

  const [routeCode, setRouteCode] = useState('');
  const [routeName, setRouteName] = useState('');
  const [originStationId, setOriginStationId] = useState('');
  const [destStationId, setDestStationId] = useState('');

  const [tripRouteId, setTripRouteId] = useState('');
  const [tripTrainId, setTripTrainId] = useState('');
  const [tripDateDhaka, setTripDateDhaka] = useState('2026-12-20');
  const [tripDepartureUtc, setTripDepartureUtc] = useState('2026-12-20T01:00:00.000Z');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleCreateTrain(event: FormEvent) {
    event.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const created = await apiFetch<TrainItem>('/api/v1/trains', {
        method: 'POST',
        body: JSON.stringify({
          code: trainCode.trim(),
          name: trainName.trim(),
          configuredSeatCount: Number(seatCount),
        }),
      });
      onTrainCreated(created);
      setTrainCode('');
      setTrainName('');
      setStatusMsg(`Train ${created.code} (${created.configuredSeatCount} seats) created.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.problem.detail : 'Unable to create train.');
    }
  }

  async function handleCreateRoute(event: FormEvent) {
    event.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const created = await apiFetch<RouteItem>('/api/v1/routes', {
        method: 'POST',
        body: JSON.stringify({
          code: routeCode.trim(),
          name: routeName.trim(),
          stops: [
            {
              stationId: originStationId.trim(),
              sequence: 0,
              departureOffsetMinutes: 0,
              boardingAllowed: true,
              alightingAllowed: false,
            },
            {
              stationId: destStationId.trim(),
              sequence: 1,
              arrivalOffsetMinutes: 300,
              boardingAllowed: false,
              alightingAllowed: true,
            },
          ],
        }),
      });
      onRouteCreated(created);
      setRouteCode('');
      setRouteName('');
      setOriginStationId('');
      setDestStationId('');
      setStatusMsg(`Route ${created.code} created.`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.problem.detail : 'Unable to create route.');
    }
  }

  async function handleCreateTrip(event: FormEvent) {
    event.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await apiFetch('/api/v1/trips', {
        method: 'POST',
        body: JSON.stringify({
          routeId: tripRouteId.trim(),
          trainId: tripTrainId.trim(),
          serviceDateDhaka: tripDateDhaka.trim(),
          departureAtUtc: tripDepartureUtc.trim(),
        }),
      });
      onTripCreated();
      setStatusMsg('Draft trip created. Configure seats and click Publish.');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.problem.detail : 'Unable to create trip.');
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1.25rem' }}>
      {statusMsg && (
        <div role="status" style={{ color: '#14532d' }}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="alert-error" role="alert">
          {errorMsg}
        </div>
      )}

      <div>
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
          Trains ({trains.length})
        </h2>
        <form
          onSubmit={(e) => void handleCreateTrain(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end', marginBottom: '0.5rem' }}
        >
          <div>
            <label htmlFor="train-code" style={{ display: 'block', fontSize: '0.88rem' }}>
              Code
            </label>
            <input
              id="train-code"
              type="text"
              value={trainCode}
              onChange={(e) => setTrainCode(e.target.value)}
              placeholder="701"
              required
            />
          </div>
          <div>
            <label htmlFor="train-name" style={{ display: 'block', fontSize: '0.88rem' }}>
              Name
            </label>
            <input
              id="train-name"
              type="text"
              value={trainName}
              onChange={(e) => setTrainName(e.target.value)}
              placeholder="Suborno Express"
              required
            />
          </div>
          <div>
            <label htmlFor="train-cap" style={{ display: 'block', fontSize: '0.88rem' }}>
              Seat Capacity
            </label>
            <input
              id="train-cap"
              type="number"
              min={1}
              max={2000}
              value={seatCount}
              onChange={(e) => setSeatCount(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn-primary">
            Add Train
          </button>
        </form>
        {trains.length > 0 && (
          <ul style={{ paddingLeft: '1.25rem' }}>
            {trains.map((t) => (
              <li key={t.id}>
                <code>{t.code}</code> — {t.name} ({t.configuredSeatCount} seats) [<code>{t.id}</code>]
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
          Routes ({routes.length})
        </h2>
        <form
          onSubmit={(e) => void handleCreateRoute(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end', marginBottom: '0.5rem' }}
        >
          <div>
            <label htmlFor="route-code" style={{ display: 'block', fontSize: '0.88rem' }}>
              Code
            </label>
            <input
              id="route-code"
              type="text"
              value={routeCode}
              onChange={(e) => setRouteCode(e.target.value)}
              placeholder="DAC-CGP"
              required
            />
          </div>
          <div>
            <label htmlFor="route-name" style={{ display: 'block', fontSize: '0.88rem' }}>
              Name
            </label>
            <input
              id="route-name"
              type="text"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              placeholder="Dhaka - Chattogram"
              required
            />
          </div>
          <div>
            <label htmlFor="route-orig" style={{ display: 'block', fontSize: '0.88rem' }}>
              Origin Station ID
            </label>
            <input
              id="route-orig"
              type="text"
              value={originStationId}
              onChange={(e) => setOriginStationId(e.target.value)}
              placeholder="UUID"
              required
            />
          </div>
          <div>
            <label htmlFor="route-dest" style={{ display: 'block', fontSize: '0.88rem' }}>
              Dest Station ID
            </label>
            <input
              id="route-dest"
              type="text"
              value={destStationId}
              onChange={(e) => setDestStationId(e.target.value)}
              placeholder="UUID"
              required
            />
          </div>
          <button type="submit" className="btn-primary">
            Add Route
          </button>
        </form>
        {routes.length > 0 && (
          <ul style={{ paddingLeft: '1.25rem' }}>
            {routes.map((r) => (
              <li key={r.id}>
                <code>{r.code}</code> — {r.name} [<code>{r.id}</code>]
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}>
          Create Draft Trip
        </h2>
        <form
          onSubmit={(e) => void handleCreateTrip(e)}
          style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'end' }}
        >
          <div>
            <label htmlFor="trip-route" style={{ display: 'block', fontSize: '0.88rem' }}>
              Route ID
            </label>
            <input
              id="trip-route"
              type="text"
              value={tripRouteId}
              onChange={(e) => setTripRouteId(e.target.value)}
              placeholder="UUID"
              required
            />
          </div>
          <div>
            <label htmlFor="trip-train" style={{ display: 'block', fontSize: '0.88rem' }}>
              Train ID
            </label>
            <input
              id="trip-train"
              type="text"
              value={tripTrainId}
              onChange={(e) => setTripTrainId(e.target.value)}
              placeholder="UUID"
              required
            />
          </div>
          <div>
            <label htmlFor="trip-date" style={{ display: 'block', fontSize: '0.88rem' }}>
              Service Date (Dhaka)
            </label>
            <input
              id="trip-date"
              type="date"
              value={tripDateDhaka}
              onChange={(e) => setTripDateDhaka(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="trip-dep" style={{ display: 'block', fontSize: '0.88rem' }}>
              Departure UTC
            </label>
            <input
              id="trip-dep"
              type="text"
              value={tripDepartureUtc}
              onChange={(e) => setTripDepartureUtc(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn-primary">
            Create Trip
          </button>
        </form>
      </div>
    </div>
  );
}
