import type { Mongoose } from 'mongoose';
import {
  ConflictError,
  NotFoundError,
  UnavailableError,
  ValidationError,
} from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import { isValidDhakaDate } from '../../../shared/time';
import type {
  ActiveAllocationView,
  SeatCatalogEntry,
  TripReadPort,
} from '../application/trips.service';
import type { TripRecord, TripStop } from '../domain/trip-search';

interface TripDoc {
  _id: string;
  operatorId: string;
  routeId: string;
  trainId: string;
  trainCode: string;
  trainName: string;
  serviceDateDhaka: string;
  departureAtUtc: Date | string;
  capacity: number;
  status: TripRecord['status'];
  stops: Array<{
    sequence: number;
    stationId: string;
    stationCode: string;
    arrivalAtUtc?: Date | string | null;
    departureAtUtc?: Date | string | null;
    boardingAllowed: boolean;
    alightingAllowed: boolean;
  }>;
  version?: number;
}

function toTripRecord(doc: TripDoc): TripRecord {
  return {
    id: doc._id,
    operatorId: doc.operatorId,
    routeId: doc.routeId,
    trainId: doc.trainId,
    trainCode: doc.trainCode,
    trainName: doc.trainName,
    serviceDateDhaka: doc.serviceDateDhaka,
    departureAtUtc: new Date(doc.departureAtUtc).toISOString(),
    capacity: doc.capacity,
    status: doc.status,
    stops: doc.stops.map((s): TripStop => ({
      sequence: s.sequence,
      stationId: s.stationId,
      stationCode: s.stationCode,
      arrivalAtUtc: s.arrivalAtUtc ? new Date(s.arrivalAtUtc).toISOString() : null,
      departureAtUtc: s.departureAtUtc ? new Date(s.departureAtUtc).toISOString() : null,
      boardingAllowed: s.boardingAllowed,
      alightingAllowed: s.alightingAllowed,
    })),
  };
}

export class MongoTripReadAdapter implements TripReadPort {
  constructor(private readonly mongoose: Mongoose) {}

  private get db() {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    return db;
  }

  async findBookableTrips(
    originStationId: string,
    destinationStationId: string,
    serviceDateDhaka: string,
  ): Promise<readonly TripRecord[]> {
    const docs = await this.db
      .collection<TripDoc>('trips')
      .find({
        status: 'bookable',
        serviceDateDhaka,
        stopStationIds: { $all: [originStationId, destinationStationId] },
      })
      .limit(100)
      .toArray();
    return docs.map(toTripRecord);
  }

  async findTripById(tripId: string): Promise<TripRecord | null> {
    const doc = await this.db.collection<TripDoc>('trips').findOne({ _id: tripId });
    return doc ? toTripRecord(doc) : null;
  }

  async listTrainSeats(trainId: string): Promise<readonly SeatCatalogEntry[]> {
    const [coaches, seats] = await Promise.all([
      this.db
        .collection<{
          _id: string;
          code: string;
          sequence: number;
          seatClass: string;
        }>('coaches')
        .find({ trainId, status: 'active' })
        .toArray(),
      this.db
        .collection<{
          _id: string;
          coachId: string;
          seatNumber: string;
          berthType: string;
        }>('seats')
        .find({ trainId, status: 'active' })
        .toArray(),
    ]);

    const coachMap = new Map(coaches.map((c) => [c._id, c]));
    return seats
      .map((s): SeatCatalogEntry | null => {
        const coach = coachMap.get(s.coachId);
        if (!coach) return null;
        return {
          seatId: s._id,
          coachId: s.coachId,
          coachCode: coach.code,
          coachSequence: coach.sequence,
          seatClass: coach.seatClass,
          seatNumber: s.seatNumber,
          berthType: s.berthType,
        };
      })
      .filter((entry): entry is SeatCatalogEntry => entry !== null)
      .sort((a, b) =>
        a.coachSequence !== b.coachSequence
          ? a.coachSequence - b.coachSequence
          : a.seatNumber.localeCompare(b.seatNumber),
      );
  }

  async listActiveAllocations(tripId: string): Promise<readonly ActiveAllocationView[]> {
    const docs = await this.db
      .collection<{
        tripId: string;
        seatId: string;
        legIndexes: number[];
        status: ActiveAllocationView['status'];
      }>('seat_allocations')
      .find({ tripId, status: { $in: ['held', 'active'] } })
      .toArray();
    return docs.map((d) => ({
      tripId: d.tripId,
      seatId: d.seatId,
      legIndexes: d.legIndexes,
      status: d.status,
    }));
  }

  async listStaffTrips(operatorId: string, limit: number): Promise<readonly TripRecord[]> {
    const docs = await this.db
      .collection<TripDoc>('trips')
      .find({ operatorId })
      .sort({ departureAtUtc: -1 })
      .limit(limit)
      .toArray();
    return docs.map(toTripRecord);
  }

  async createStaffTrip(
    operatorId: string,
    actorId: string,
    input: {
      readonly routeId: string;
      readonly trainId: string;
      readonly serviceDateDhaka: string;
      readonly departureAtUtc: string;
    },
  ): Promise<TripRecord> {
    if (!isValidDhakaDate(input.serviceDateDhaka)) {
      throw new ValidationError('VALIDATION_FAILED', 'serviceDateDhaka must be YYYY-MM-DD.');
    }

    const [route, train] = await Promise.all([
      this.db
        .collection<{
          _id: string;
          status: string;
          stops: Array<{
            stationId: string;
            sequence: number;
            arrivalOffsetMinutes?: number | null;
            departureOffsetMinutes?: number | null;
            boardingAllowed: boolean;
            alightingAllowed: boolean;
          }>;
        }>('routes')
        .findOne({ _id: input.routeId, operatorId, status: 'active' }),
      this.db
        .collection<{
          _id: string;
          code: string;
          name: string;
          configuredSeatCount: number;
          status: string;
        }>('trains')
        .findOne({ _id: input.trainId, operatorId, status: 'active' }),
    ]);

    if (!route) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Active route not found for operator.');
    }
    if (!train) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Active train not found for operator.');
    }

    const stationIds = route.stops.map((s) => s.stationId);
    const stations = await this.db
      .collection<{ _id: string; code: string }>('stations')
      .find({ _id: { $in: stationIds }, operatorId })
      .toArray();
    const stationCodeMap = new Map(stations.map((st) => [st._id, st.code]));

    const baseMs = Date.parse(input.departureAtUtc);
    const stops: TripStop[] = route.stops.map((s) => ({
      sequence: s.sequence,
      stationId: s.stationId,
      stationCode: stationCodeMap.get(s.stationId) ?? s.stationId,
      arrivalAtUtc:
        s.arrivalOffsetMinutes !== null && s.arrivalOffsetMinutes !== undefined
          ? new Date(baseMs + s.arrivalOffsetMinutes * 60_000).toISOString()
          : null,
      departureAtUtc:
        s.departureOffsetMinutes !== null && s.departureOffsetMinutes !== undefined
          ? new Date(baseMs + s.departureOffsetMinutes * 60_000).toISOString()
          : null,
      boardingAllowed: s.boardingAllowed,
      alightingAllowed: s.alightingAllowed,
    }));

    const id = generateUuidV7();
    const now = new Date();
    const doc = {
      _id: id,
      operatorId,
      routeId: input.routeId,
      trainId: input.trainId,
      trainCode: train.code,
      trainName: train.name,
      serviceDateDhaka: input.serviceDateDhaka,
      departureAtUtc: new Date(input.departureAtUtc),
      capacity: train.configuredSeatCount,
      status: 'draft' as const,
      stops: stops.map((s) => ({
        ...s,
        arrivalAtUtc: s.arrivalAtUtc ? new Date(s.arrivalAtUtc) : null,
        departureAtUtc: s.departureAtUtc ? new Date(s.departureAtUtc) : null,
      })),
      stopStationIds: stationIds,
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
    };

    await this.db.collection('trips').insertOne(doc as never);
    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId,
      actorId,
      entityType: 'trip',
      entityId: id,
      action: 'trip.created',
      occurredAtUtc: now,
    } as never);

    return toTripRecord(doc);
  }

  async publishTrip(operatorId: string, tripId: string, actorId: string): Promise<TripRecord> {
    const trip = await this.db
      .collection<TripDoc>('trips')
      .findOne({ _id: tripId, operatorId });
    if (!trip) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Trip not found.');
    }
    if (trip.status !== 'draft') {
      throw new ConflictError('INVALID_STATE_TRANSITION', 'Only draft trips can be published.');
    }

    const activeSeatCount = await this.db
      .collection('seats')
      .countDocuments({ operatorId, trainId: trip.trainId, status: 'active' });
    if (activeSeatCount < 1) {
      throw new ValidationError(
        'TRAIN_SEATS_REQUIRED',
        'Train must have configured active seats before publishing a trip.',
      );
    }

    const updated = await this.db.collection<TripDoc>('trips').findOneAndUpdate(
      { _id: tripId, operatorId, status: 'draft' },
      { $set: { status: 'bookable', updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw new ConflictError('CONFLICT_VERSION', 'Trip could not be published.');
    }

    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId,
      actorId,
      entityType: 'trip',
      entityId: tripId,
      action: 'trip.published',
      occurredAtUtc: new Date(),
    } as never);

    return toTripRecord(updated);
  }

  async transitionTripStatus(
    operatorId: string,
    tripId: string,
    nextStatus: 'cancelled' | 'archived',
    actorId: string,
  ): Promise<TripRecord> {
    const updated = await this.db.collection<TripDoc>('trips').findOneAndUpdate(
      { _id: tripId, operatorId },
      { $set: { status: nextStatus, updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Trip not found.');
    }
    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId,
      actorId,
      entityType: 'trip',
      entityId: tripId,
      action: `trip.${nextStatus}`,
      occurredAtUtc: new Date(),
    } as never);
    return toTripRecord(updated);
  }
}
