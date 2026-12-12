import { AsyncLocalStorage } from 'async_hooks';
import type { ClientSession, Mongoose } from 'mongoose';
import { ConflictError, UnavailableError } from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import type { AuthenticatedActor } from '../../identity/domain/auth-context';
import type {
  BookingRecord,
  BookingStorePort,
  IdempotencyRecord,
} from '../application/bookings.service';
import type { IdempotentOperation } from '../domain/idempotency';

function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Real MongoDB replica-set ACID transaction store (ADR-0004, docs/04-database-design.md).
 * Uses AsyncLocalStorage to pass the active ClientSession transparently across calls
 * inside runInTransaction().
 */
export class MongoBookingStoreAdapter implements BookingStorePort {
  private readonly sessionStorage = new AsyncLocalStorage<ClientSession>();

  constructor(private readonly mongoose: Mongoose) {}

  private get db() {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    return db;
  }

  private get activeSession(): ClientSession | undefined {
    return this.sessionStorage.getStore();
  }

  async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    const session = await this.mongoose.startSession();
    try {
      let output!: T;
      await session.withTransaction(async () => {
        output = await this.sessionStorage.run(session, fn);
      });
      return output;
    } finally {
      await session.endSession();
    }
  }

  async findIdempotency(
    actorId: string,
    operation: IdempotentOperation,
    key: string,
  ): Promise<IdempotencyRecord | null> {
    const doc = await this.db
      .collection<IdempotencyRecord>('idempotency_keys')
      .findOne({ actorId, operation, key }, { session: this.activeSession });
    return doc ?? null;
  }

  async saveIdempotency(record: IdempotencyRecord): Promise<void> {
    await this.db.collection('idempotency_keys').insertOne(
      {
        _id: generateUuidV7(),
        ...record,
        status: 'completed',
        createdAtUtc: new Date(),
        expiresAtUtc: null,
      } as never,
      { session: this.activeSession },
    );
  }

  async findBookableTripForBooking(tripId: string) {
    const trip = await this.db
      .collection<{
        _id: string;
        operatorId: string;
        trainCode?: string;
        trainName?: string;
        serviceDateDhaka: string;
        departureAtUtc: Date;
        status: string;
        stops: Array<{ sequence: number; stationCode: string }>;
      }>('trips')
      .findOne({ _id: tripId }, { session: this.activeSession });
    if (!trip) return null;
    return {
      id: trip._id,
      operatorId: trip.operatorId,
      trainCode: trip.trainCode ?? '',
      trainName: trip.trainName ?? '',
      serviceDateDhaka: trip.serviceDateDhaka,
      departureAtUtc: new Date(trip.departureAtUtc).toISOString(),
      status: trip.status,
      stops: trip.stops,
    };
  }

  async findSeatSnapshots(tripId: string, seatIds: readonly string[]) {
    const trip = await this.db
      .collection<{ _id: string; trainId: string }>('trips')
      .findOne({ _id: tripId }, { session: this.activeSession });
    if (!trip) return [];

    const seats = await this.db
      .collection<{
        _id: string;
        coachId: string;
        seatNumber: string;
      }>('seats')
      .find(
        { _id: { $in: [...seatIds] }, trainId: trip.trainId, status: 'active' },
        { session: this.activeSession },
      )
      .toArray();

    const coachIds = [...new Set(seats.map((s) => s.coachId))];
    const coaches = await this.db
      .collection<{ _id: string; code: string }>('coaches')
      .find({ _id: { $in: coachIds } }, { session: this.activeSession })
      .toArray();
    const coachCodeMap = new Map(coaches.map((c) => [c._id, c.code]));

    return seats.map((s) => ({
      seatId: s._id,
      seatNumber: s.seatNumber,
      coachCode: coachCodeMap.get(s.coachId) ?? '',
      farePoisha: 0, // TODO(Q-004): Compute from fares collection once fare rules finalized.
    }));
  }

  async allocateSeatsOrThrowConflict(input: {
    readonly operatorId: string;
    readonly tripId: string;
    readonly bookingId: string;
    readonly fromStopSequence: number;
    readonly toStopSequence: number;
    readonly legIndexes: readonly number[];
    readonly seatIds: readonly string[];
  }): Promise<void> {
    const now = new Date();
    const docs = input.seatIds.map((seatId) => ({
      _id: generateUuidV7(),
      operatorId: input.operatorId,
      tripId: input.tripId,
      seatId,
      bookingId: input.bookingId,
      fromStopSequence: input.fromStopSequence,
      toStopSequence: input.toStopSequence,
      legIndexes: [...input.legIndexes],
      status: 'active',
      expiresAtUtc: null,
      allocatedAtUtc: now,
      releasedAtUtc: null,
    }));

    try {
      await this.db
        .collection('seat_allocations')
        .insertMany(docs as never[], { session: this.activeSession, ordered: true });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          'INVENTORY_SEAT_ALREADY_ALLOCATED',
          'One or more selected seats are already allocated.',
        );
      }
      throw error;
    }
  }

  async insertBooking(booking: BookingRecord): Promise<void> {
    await this.db.collection('bookings').insertOne(
      {
        _id: booking.id,
        reference: booking.reference,
        operatorId: booking.operatorId,
        userId: booking.userId,
        tripId: booking.tripId,
        fromStopSequence: booking.fromStopSequence,
        toStopSequence: booking.toStopSequence,
        status: booking.status,
        totalPoisha: booking.totalPoisha,
        currency: booking.currency,
        expiresAtUtc: null,
        confirmedAtUtc: booking.confirmedAtUtc ? new Date(booking.confirmedAtUtc) : null,
        cancelledAtUtc: null,
        cancellationReason: null,
        snapshot: booking.snapshot,
        idempotencyKeyId: booking.id,
        version: booking.version,
        schemaVersion: 1,
        createdAtUtc: new Date(booking.createdAtUtc),
        updatedAtUtc: new Date(booking.updatedAtUtc),
      } as never,
      { session: this.activeSession },
    );

    if (booking.passengers.length > 0) {
      await this.db.collection('booking_passengers').insertMany(
        booking.passengers.map((p) => ({
          _id: p.id,
          operatorId: booking.operatorId,
          bookingId: booking.id,
          seatId: p.seatId,
          seatLabelSnapshot: p.seatLabelSnapshot,
          coachCodeSnapshot: p.coachCodeSnapshot,
          farePoisha: p.farePoisha,
          fullName: p.fullName,
          identityFields: p.identityFields,
          status: p.status,
        })) as never[],
        { session: this.activeSession },
      );
    }
  }

  async findBookingById(bookingId: string): Promise<BookingRecord | null> {
    const doc = await this.db
      .collection<{ _id: string } & Record<string, unknown>>('bookings')
      .findOne({ _id: bookingId }, { session: this.activeSession });
    if (!doc) return null;
    const passengers = await this.db
      .collection<{ _id: string } & Record<string, unknown>>('booking_passengers')
      .find({ bookingId }, { session: this.activeSession })
      .toArray();
    return {
      ...(doc as unknown as BookingRecord),
      id: String(doc['_id']),
      passengers: passengers.map((p) => ({
        ...(p as unknown as BookingRecord['passengers'][number]),
        id: String(p['_id']),
      })),
    };
  }

  async listBookingsForActor(
    actor: AuthenticatedActor,
    limit: number,
  ): Promise<readonly BookingRecord[]> {
    const filter =
      actor.role === 'admin'
        ? {}
        : actor.role === 'operator'
          ? { operatorId: actor.operatorId ?? '__none__' }
          : { userId: actor.userId };

    const docs = await this.db
      .collection<Record<string, unknown>>('bookings')
      .find(filter, { session: this.activeSession })
      .sort({ createdAtUtc: -1 })
      .limit(limit)
      .toArray();

    return docs.map((d) => ({
      ...(d as unknown as BookingRecord),
      id: String(d['_id']),
      passengers: [],
    }));
  }

  async cancelBookingAndReleaseSeats(
    bookingId: string,
    reason: string | null,
    cancelledAtUtc: string,
  ) {
    const activeAllocs = await this.db
      .collection<{ _id: string; seatId: string }>('seat_allocations')
      .find({ bookingId, status: { $in: ['held', 'active'] } }, { session: this.activeSession })
      .toArray();

    const now = new Date(cancelledAtUtc);
    await this.db.collection('seat_allocations').updateMany(
      { bookingId, status: { $in: ['held', 'active'] } },
      { $set: { status: 'released', releasedAtUtc: now } },
      { session: this.activeSession },
    );

    await this.db
      .collection<{ _id: string; version: number }>('bookings')
      .updateOne(
      { _id: bookingId },
      {
        $set: {
          status: 'cancelled',
          cancelledAtUtc: now,
          cancellationReason: reason,
          updatedAtUtc: now,
        },
        $inc: { version: 1 },
      },
      { session: this.activeSession },
    );

    const updated = (await this.findBookingById(bookingId))!;
    return {
      releasedSeatIds: activeAllocs.map((a) => a.seatId),
      updated,
    };
  }

  async appendAuditAndOutbox(input: {
    readonly operatorId: string;
    readonly actorId: string;
    readonly actorRole: string;
    readonly action: string;
    readonly entityId: string;
    readonly eventType: 'BookingConfirmed' | 'BookingCancelled';
  }): Promise<void> {
    const now = new Date();
    await this.db.collection('audit_events').insertOne(
      {
        _id: generateUuidV7(),
        operatorId: input.operatorId,
        actorId: input.actorId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: 'booking',
        entityId: input.entityId,
        correlationId: generateUuidV7(),
        redactedSummary: { eventType: input.eventType },
        occurredAtUtc: now,
      } as never,
      { session: this.activeSession },
    );

    await this.db.collection('notification_outbox').insertOne(
      {
        _id: generateUuidV7(),
        operatorId: input.operatorId,
        bookingId: input.entityId,
        eventId: generateUuidV7(),
        eventType: input.eventType,
        channel: 'pending_q008',
        templateKey: input.eventType,
        payloadRef: { bookingId: input.entityId },
        status: 'pending',
        attempts: 0,
        nextAttemptAtUtc: now,
        lockedUntilUtc: null,
        lastErrorCode: null,
        sentAtUtc: null,
        createdAtUtc: now,
      } as never,
      { session: this.activeSession },
    );
  }
}
