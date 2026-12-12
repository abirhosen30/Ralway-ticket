import { ValidationError } from '../../../shared/errors';
import { dhakaDateToUtcRange, isValidDhakaDate } from '../../../shared/time';

export interface TripStop {
  readonly sequence: number;
  readonly stationId: string;
  readonly stationCode: string;
  readonly arrivalAtUtc?: string | null;
  readonly departureAtUtc?: string | null;
  readonly boardingAllowed: boolean;
  readonly alightingAllowed: boolean;
}

export interface TripRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly routeId: string;
  readonly trainId: string;
  readonly trainCode: string;
  readonly trainName: string;
  readonly serviceDateDhaka: string;
  readonly departureAtUtc: string;
  readonly capacity: number;
  readonly status: 'draft' | 'bookable' | 'closed' | 'completed' | 'cancelled' | 'archived';
  readonly stops: readonly TripStop[];
}

export function validateTripSearchParams(
  originStationId: string,
  destinationStationId: string,
  serviceDateDhaka: string,
): { readonly startUtc: Date; readonly endUtc: Date } {
  if (originStationId === destinationStationId) {
    throw new ValidationError(
      'INVALID_ROUTE_STOPS',
      'originStationId and destinationStationId must be different.',
    );
  }
  if (!isValidDhakaDate(serviceDateDhaka)) {
    throw new ValidationError(
      'VALIDATION_FAILED',
      'serviceDateDhaka must be a valid YYYY-MM-DD date.',
    );
  }
  return dhakaDateToUtcRange(serviceDateDhaka);
}

export function matchesTripRouteSegment(
  trip: TripRecord,
  originStationId: string,
  destinationStationId: string,
): { readonly fromStopSequence: number; readonly toStopSequence: number } | null {
  const originStop = trip.stops.find((s) => s.stationId === originStationId);
  const destStop = trip.stops.find((s) => s.stationId === destinationStationId);
  if (!originStop || !destStop) {
    return null;
  }
  if (originStop.sequence >= destStop.sequence) {
    return null;
  }
  if (!originStop.boardingAllowed || !destStop.alightingAllowed) {
    return null;
  }
  return {
    fromStopSequence: originStop.sequence,
    toStopSequence: destStop.sequence,
  };
}
