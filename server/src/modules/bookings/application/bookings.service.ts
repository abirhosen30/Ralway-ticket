import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import { createMoney, sumMoney } from '../../../shared/money';
import {
  assertBookingAccess,
  AuthenticatedActor,
} from '../../identity/domain/auth-context';
import { computeLegIndexes } from '../../inventory/domain/seat-allocation';
import {
  assertIdempotencyPayloadMatches,
  hashIdempotentPayload,
  IdempotentOperation,
} from '../domain/idempotency';

export interface BookingPassengerRecord {
  readonly id: string;
  readonly seatId: string;
  readonly seatLabelSnapshot: string;
  readonly coachCodeSnapshot: string;
  readonly farePoisha: number;
  readonly fullName: string;
  readonly identityFields: Record<string, unknown>;
  readonly status: 'active' | 'cancelled';
}

export interface BookingRecord {
  readonly id: string;
  readonly reference: string;
  readonly operatorId: string;
  readonly userId: string;
  readonly tripId: string;
  readonly fromStopSequence: number;
  readonly toStopSequence: number;
  readonly status: 'held' | 'confirmed' | 'cancelled' | 'expired';
  readonly totalPoisha: number;
  readonly currency: 'BDT';
  readonly paymentRequired: false;
  readonly confirmedAtUtc: string | null;
  readonly cancelledAtUtc: string | null;
  readonly cancellationReason: string | null;
  readonly snapshot: {
    readonly trainCode: string;
    readonly trainName: string;
    readonly originStationCode: string;
    readonly destinationStationCode: string;
    readonly serviceDateDhaka: string;
    readonly departureAtUtc: string;
  };
  readonly passengers: readonly BookingPassengerRecord[];
  readonly version: number;
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface IdempotencyRecord {
  readonly actorId: string;
  readonly operation: IdempotentOperation;
  readonly key: string;
  readonly requestHash: string;
  readonly responseStatus: number;
  readonly responseBody: unknown;
}

export interface BookingStorePort {
  runInTransaction<T>(fn: () => Promise<T>): Promise<T>;
  findIdempotency(
    actorId: string,
    operation: IdempotentOperation,
    key: string,
  ): Promise<IdempotencyRecord | null>;
  saveIdempotency(record: IdempotencyRecord): Promise<void>;
  findBookableTripForBooking(tripId: string): Promise<{
    readonly id: string;
    readonly operatorId: string;
    readonly trainCode: string;
    readonly trainName: string;
    readonly serviceDateDhaka: string;
    readonly departureAtUtc: string;
    readonly status: string;
    readonly stops: readonly {
      readonly sequence: number;
      readonly stationCode: string;
    }[];
  } | null>;
  findSeatSnapshots(
    trainTripId: string,
    seatIds: readonly string[],
  ): Promise<
    readonly {
      readonly seatId: string;
      readonly seatNumber: string;
      readonly coachCode: string;
      readonly farePoisha: number;
    }[]
  >;
  allocateSeatsOrThrowConflict(input: {
    readonly operatorId: string;
    readonly tripId: string;
    readonly bookingId: string;
    readonly fromStopSequence: number;
    readonly toStopSequence: number;
    readonly legIndexes: readonly number[];
    readonly seatIds: readonly string[];
  }): Promise<void>;
  insertBooking(booking: BookingRecord): Promise<void>;
  findBookingById(bookingId: string): Promise<BookingRecord | null>;
  listBookingsForActor(actor: AuthenticatedActor, limit: number): Promise<readonly BookingRecord[]>;
  cancelBookingAndReleaseSeats(
    bookingId: string,
    reason: string | null,
    cancelledAtUtc: string,
  ): Promise<{ readonly releasedSeatIds: readonly string[]; readonly updated: BookingRecord }>;
  appendAuditAndOutbox(input: {
    readonly operatorId: string;
    readonly actorId: string;
    readonly actorRole: string;
    readonly action: string;
    readonly entityId: string;
    readonly eventType: 'BookingConfirmed' | 'BookingCancelled';
  }): Promise<void>;
}

export const BOOKING_STORE = Symbol('BOOKING_STORE');

@Injectable()
export class BookingsService {
  constructor(
    @Optional() @Inject(BOOKING_STORE) private readonly store?: BookingStorePort,
  ) {}

  async createBooking(
    actor: AuthenticatedActor,
    idempotencyKey: string,
    input: {
      readonly tripId: string;
      readonly fromStopSequence: number;
      readonly toStopSequence: number;
      readonly seatIds: readonly string[];
      readonly passengers: readonly {
        readonly seatId: string;
        readonly fullName: string;
        readonly identityFields?: Record<string, unknown>;
      }[];
    },
  ): Promise<{ readonly status: number; readonly body: BookingRecord }> {
    if (!this.store) {
      throw new ValidationError('SERVICE_UNCONFIGURED', 'Booking store not configured.');
    }

    if (input.seatIds.length !== input.passengers.length) {
      throw new ValidationError(
        'VALIDATION_FAILED',
        'Each selected seat must map 1-to-1 to a passenger entry.',
      );
    }

    const requestHash = hashIdempotentPayload(input);
    const existingIdem = await this.store.findIdempotency(
      actor.userId,
      'create_booking',
      idempotencyKey,
    );
    if (existingIdem) {
      assertIdempotencyPayloadMatches(existingIdem.requestHash, requestHash);
      return {
        status: existingIdem.responseStatus,
        body: existingIdem.responseBody as BookingRecord,
      };
    }

    const created = await this.store.runInTransaction(async () => {
      const trip = await this.store!.findBookableTripForBooking(input.tripId);
      if (!trip) {
        throw new NotFoundError('RESOURCE_NOT_FOUND', 'Trip not found.');
      }
      if (trip.status !== 'bookable') {
        throw new ValidationError('TRIP_NOT_BOOKABLE', 'Trip is not open for booking.');
      }

      const originStop = trip.stops.find((s) => s.sequence === input.fromStopSequence);
      const destStop = trip.stops.find((s) => s.sequence === input.toStopSequence);
      if (!originStop || !destStop || input.fromStopSequence >= input.toStopSequence) {
        throw new ValidationError(
          'INVALID_ROUTE_STOPS',
          'Invalid origin/destination stop sequence for this trip.',
        );
      }

      const seats = await this.store!.findSeatSnapshots(trip.id, input.seatIds);
      if (seats.length !== new Set(input.seatIds).size) {
        throw new ValidationError('VALIDATION_FAILED', 'One or more seatIds are invalid.');
      }

      const bookingId = generateUuidV7();
      const legIndexes = computeLegIndexes(
        input.fromStopSequence,
        input.toStopSequence,
        'whole_trip',
      );

      await this.store!.allocateSeatsOrThrowConflict({
        operatorId: trip.operatorId,
        tripId: trip.id,
        bookingId,
        fromStopSequence: input.fromStopSequence,
        toStopSequence: input.toStopSequence,
        legIndexes,
        seatIds: input.seatIds,
      });

      const seatById = new Map(seats.map((s) => [s.seatId, s]));
      const passengers: BookingPassengerRecord[] = input.passengers.map((p) => {
        const seat = seatById.get(p.seatId);
        if (!seat) {
          throw new ValidationError('VALIDATION_FAILED', 'Passenger seatId mismatch.');
        }
        return {
          id: generateUuidV7(),
          seatId: seat.seatId,
          seatLabelSnapshot: `${seat.coachCode}-${seat.seatNumber}`,
          coachCodeSnapshot: seat.coachCode,
          farePoisha: createMoney(seat.farePoisha).amountPoisha,
          fullName: p.fullName,
          identityFields: p.identityFields ?? {},
          status: 'active',
        };
      });

      const totalMoney = sumMoney(passengers.map((p) => createMoney(p.farePoisha)));
      const nowUtc = new Date().toISOString();
      // TODO(Q-006): Replace temporary non-sequential reference with approved PNR format.
      const reference = `RLY-${bookingId.slice(-8).toUpperCase()}`;

      const booking: BookingRecord = {
        id: bookingId,
        reference,
        operatorId: trip.operatorId,
        userId: actor.userId,
        tripId: trip.id,
        fromStopSequence: input.fromStopSequence,
        toStopSequence: input.toStopSequence,
        status: 'confirmed',
        totalPoisha: totalMoney.amountPoisha,
        currency: 'BDT',
        paymentRequired: false,
        confirmedAtUtc: nowUtc,
        cancelledAtUtc: null,
        cancellationReason: null,
        snapshot: {
          trainCode: trip.trainCode,
          trainName: trip.trainName,
          originStationCode: originStop.stationCode,
          destinationStationCode: destStop.stationCode,
          serviceDateDhaka: trip.serviceDateDhaka,
          departureAtUtc: trip.departureAtUtc,
        },
        passengers,
        version: 1,
        createdAtUtc: nowUtc,
        updatedAtUtc: nowUtc,
      };

      await this.store!.insertBooking(booking);
      await this.store!.appendAuditAndOutbox({
        operatorId: trip.operatorId,
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'booking.confirmed',
        entityId: bookingId,
        eventType: 'BookingConfirmed',
      });
      await this.store!.saveIdempotency({
        actorId: actor.userId,
        operation: 'create_booking',
        key: idempotencyKey,
        requestHash,
        responseStatus: 201,
        responseBody: booking,
      });

      return booking;
    });

    return { status: 201, body: created };
  }

  async listBookings(actor: AuthenticatedActor, limit: number) {
    if (!this.store) {
      return { data: [], meta: { limit, nextCursor: null, hasMore: false } };
    }
    const items = await this.store.listBookingsForActor(actor, limit);
    return {
      data: items.map((b) => ({
        id: b.id,
        reference: b.reference,
        operatorId: b.operatorId,
        tripId: b.tripId,
        status: b.status,
        totalPoisha: b.totalPoisha,
        currency: b.currency,
        createdAtUtc: b.createdAtUtc,
      })),
      meta: { limit, nextCursor: null, hasMore: items.length >= limit },
    };
  }

  async getBooking(actor: AuthenticatedActor, bookingId: string): Promise<BookingRecord> {
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Booking not found.');
    }
    const booking = await this.store.findBookingById(bookingId);
    if (!booking) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Booking not found.');
    }
    assertBookingAccess(actor, booking);
    return booking;
  }

  async cancelBooking(
    actor: AuthenticatedActor,
    bookingId: string,
    idempotencyKey: string,
    reason: string | null,
  ) {
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Booking not found.');
    }

    const requestHash = hashIdempotentPayload({ bookingId, reason });
    const existingIdem = await this.store.findIdempotency(
      actor.userId,
      'cancel_booking',
      idempotencyKey,
    );
    if (existingIdem) {
      assertIdempotencyPayloadMatches(existingIdem.requestHash, requestHash);
      return existingIdem.responseBody;
    }

    return this.store.runInTransaction(async () => {
      const booking = await this.store!.findBookingById(bookingId);
      if (!booking) {
        throw new NotFoundError('RESOURCE_NOT_FOUND', 'Booking not found.');
      }
      assertBookingAccess(actor, booking);

      if (booking.status === 'cancelled') {
        throw new ConflictError(
          'BOOKING_ALREADY_CANCELLED',
          'Booking is already cancelled.',
        );
      }

      // TODO(Q-001): Enforce approved cancellation cut-off window once finalized.
      const cancelledAtUtc = new Date().toISOString();
      const { releasedSeatIds } = await this.store!.cancelBookingAndReleaseSeats(
        bookingId,
        reason,
        cancelledAtUtc,
      );

      await this.store!.appendAuditAndOutbox({
        operatorId: booking.operatorId,
        actorId: actor.userId,
        actorRole: actor.role,
        action: 'booking.cancelled',
        entityId: booking.id,
        eventType: 'BookingCancelled',
      });

      const response = {
        bookingId: booking.id,
        reference: booking.reference,
        status: 'cancelled' as const,
        cancelledAtUtc,
        refundIssued: false as const,
        noRefundNotice:
          'Your booking has been cancelled and seats released. No monetary refund is issued in v1.',
        releasedSeatIds,
      };

      await this.store!.saveIdempotency({
        actorId: actor.userId,
        operation: 'cancel_booking',
        key: idempotencyKey,
        requestHash,
        responseStatus: 200,
        responseBody: response,
      });

      return response;
    });
  }
}
