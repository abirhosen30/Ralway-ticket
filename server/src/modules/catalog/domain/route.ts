import { ValidationError } from '../../../shared/errors';

export interface RouteStopSpec {
  readonly stationId: string;
  readonly sequence: number;
  readonly arrivalOffsetMinutes?: number | null;
  readonly departureOffsetMinutes?: number | null;
  readonly boardingAllowed: boolean;
  readonly alightingAllowed: boolean;
}

/**
 * Validates ordered route stops: >= 2 stops, contiguous 0..N sequences,
 * no duplicate stations, and monotonic time offsets (FR-003, Q-005).
 */
export function validateRouteStops(stops: readonly RouteStopSpec[]): void {
  if (stops.length < 2) {
    throw new ValidationError(
      'INVALID_ROUTE_STOPS',
      'A route must contain at least two stops.',
    );
  }

  const seenStations = new Set<string>();
  const sorted = [...stops].sort((a, b) => a.sequence - b.sequence);

  let prevOffset = -1;
  for (let i = 0; i < sorted.length; i++) {
    const stop = sorted[i];
    if (!stop) continue;

    if (stop.sequence !== i) {
      throw new ValidationError(
        'INVALID_ROUTE_STOPS',
        `Route stop sequences must be contiguous starting at 0; expected ${i}, got ${stop.sequence}.`,
      );
    }
    if (seenStations.has(stop.stationId)) {
      throw new ValidationError(
        'INVALID_ROUTE_STOPS',
        `Duplicate stationId "${stop.stationId}" in route stops.`,
      );
    }
    seenStations.add(stop.stationId);

    const arrival = stop.arrivalOffsetMinutes ?? null;
    const departure = stop.departureOffsetMinutes ?? null;

    if (arrival !== null && arrival < prevOffset) {
      throw new ValidationError(
        'INVALID_ROUTE_STOPS',
        `Stop sequence ${i} arrival offset cannot precede previous stop.`,
      );
    }
    if (departure !== null && arrival !== null && departure < arrival) {
      throw new ValidationError(
        'INVALID_ROUTE_STOPS',
        `Stop sequence ${i} departure offset cannot precede arrival offset.`,
      );
    }

    prevOffset = departure ?? arrival ?? prevOffset;
  }
}
