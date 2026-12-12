import { Inject, Injectable, Optional } from '@nestjs/common';
import { NotFoundError, ValidationError } from '../../../shared/errors';
import {
  computeLegIndexes,
  doLegIndexesOverlap,
} from '../../inventory/domain/seat-allocation';
import {
  matchesTripRouteSegment,
  TripRecord,
  validateTripSearchParams,
} from '../domain/trip-search';

export interface SeatCatalogEntry {
  readonly seatId: string;
  readonly coachId: string;
  readonly coachCode: string;
  readonly coachSequence: number;
  readonly seatClass: string;
  readonly seatNumber: string;
  readonly berthType: string;
}

export interface ActiveAllocationView {
  readonly tripId: string;
  readonly seatId: string;
  readonly legIndexes: readonly number[];
  readonly status: 'held' | 'active' | 'released' | 'expired';
}

export interface TripReadPort {
  findBookableTrips(
    originStationId: string,
    destinationStationId: string,
    serviceDateDhaka: string,
  ): Promise<readonly TripRecord[]>;
  findTripById(tripId: string): Promise<TripRecord | null>;
  listTrainSeats(trainId: string): Promise<readonly SeatCatalogEntry[]>;
  listActiveAllocations(tripId: string): Promise<readonly ActiveAllocationView[]>;
}

export const TRIP_READ_PORT = Symbol('TRIP_READ_PORT');

@Injectable()
export class TripsService {
  constructor(
    @Optional() @Inject(TRIP_READ_PORT) private readonly tripReadPort?: TripReadPort,
  ) {}

  async searchTrips(params: {
    originStationId: string;
    destinationStationId: string;
    serviceDateDhaka: string;
    limit: number;
    sort: 'departureAtUtc:asc' | 'departureAtUtc:desc';
  }) {
    validateTripSearchParams(
      params.originStationId,
      params.destinationStationId,
      params.serviceDateDhaka,
    );

    if (!this.tripReadPort) {
      return {
        data: [],
        meta: { limit: params.limit, nextCursor: null, hasMore: false },
      };
    }

    const candidates = await this.tripReadPort.findBookableTrips(
      params.originStationId,
      params.destinationStationId,
      params.serviceDateDhaka,
    );

    const matched: Array<{
      trip: TripRecord;
      fromStopSequence: number;
      toStopSequence: number;
    }> = [];

    for (const trip of candidates) {
      if (trip.status !== 'bookable') continue;
      const segment = matchesTripRouteSegment(
        trip,
        params.originStationId,
        params.destinationStationId,
      );
      if (segment) {
        matched.push({ trip, ...segment });
      }
    }

    matched.sort((a, b) => {
      const diff =
        Date.parse(a.trip.departureAtUtc) - Date.parse(b.trip.departureAtUtc);
      return params.sort === 'departureAtUtc:desc' ? -diff : diff;
    });

    const page = matched.slice(0, params.limit);
    const results = await Promise.all(
      page.map(async ({ trip, fromStopSequence, toStopSequence }) => {
        const allocations = await this.tripReadPort!.listActiveAllocations(trip.id);
        const requestedLegs = computeLegIndexes(fromStopSequence, toStopSequence, 'whole_trip');
        const occupiedSeats = new Set(
          allocations
            .filter(
              (a) =>
                (a.status === 'active' || a.status === 'held') &&
                doLegIndexesOverlap(a.legIndexes, requestedLegs),
            )
            .map((a) => a.seatId),
        );
        return {
          id: trip.id,
          operatorId: trip.operatorId,
          routeId: trip.routeId,
          trainId: trip.trainId,
          trainCode: trip.trainCode,
          trainName: trip.trainName,
          serviceDateDhaka: trip.serviceDateDhaka,
          departureAtUtc: trip.departureAtUtc,
          capacity: trip.capacity,
          advisoryAvailableSeats: Math.max(0, trip.capacity - occupiedSeats.size),
          startingFarePoisha: null,
          currency: 'BDT' as const,
          status: trip.status,
        };
      }),
    );

    return {
      data: results,
      meta: {
        limit: params.limit,
        nextCursor: null,
        hasMore: matched.length > params.limit,
      },
    };
  }

  async getTripDetail(tripId: string): Promise<TripRecord> {
    if (!this.tripReadPort) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Trip not found.');
    }
    const trip = await this.tripReadPort.findTripById(tripId);
    if (!trip || trip.status === 'draft' || trip.status === 'archived') {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Trip not found.');
    }
    return trip;
  }

  async getAdvisorySeatMap(
    tripId: string,
    fromStopSequence?: number,
    toStopSequence?: number,
  ) {
    const trip = await this.getTripDetail(tripId);
    if (
      fromStopSequence !== undefined &&
      toStopSequence !== undefined &&
      toStopSequence <= fromStopSequence
    ) {
      throw new ValidationError(
        'INVALID_ROUTE_STOPS',
        'toStopSequence must be greater than fromStopSequence.',
      );
    }

    const [seats, allocations] = await Promise.all([
      this.tripReadPort!.listTrainSeats(trip.trainId),
      this.tripReadPort!.listActiveAllocations(trip.id),
    ]);

    const requestedLegs =
      fromStopSequence !== undefined && toStopSequence !== undefined
        ? computeLegIndexes(fromStopSequence, toStopSequence, 'segment')
        : computeLegIndexes(0, Math.max(1, trip.stops.length - 1), 'whole_trip');

    const takenSeatIds = new Set(
      allocations
        .filter(
          (a) =>
            (a.status === 'active' || a.status === 'held') &&
            doLegIndexesOverlap(a.legIndexes, requestedLegs),
        )
        .map((a) => a.seatId),
    );

    const coachMap = new Map<
      string,
      {
        coachId: string;
        code: string;
        sequence: number;
        seatClass: string;
        seats: Array<{
          seatId: string;
          seatNumber: string;
          berthType: string;
          isAvailable: boolean;
        }>;
      }
    >();

    for (const seat of seats) {
      let coach = coachMap.get(seat.coachId);
      if (!coach) {
        coach = {
          coachId: seat.coachId,
          code: seat.coachCode,
          sequence: seat.coachSequence,
          seatClass: seat.seatClass,
          seats: [],
        };
        coachMap.set(seat.coachId, coach);
      }
      coach.seats.push({
        seatId: seat.seatId,
        seatNumber: seat.seatNumber,
        berthType: seat.berthType,
        isAvailable: !takenSeatIds.has(seat.seatId),
      });
    }

    const coaches = [...coachMap.values()].sort((a, b) => a.sequence - b.sequence);
    return {
      tripId: trip.id,
      capacity: trip.capacity,
      advisoryTimestampUtc: new Date().toISOString(),
      coaches,
    };
  }
}
