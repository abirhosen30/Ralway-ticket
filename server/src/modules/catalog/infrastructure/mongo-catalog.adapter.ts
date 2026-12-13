import type { Mongoose } from 'mongoose';
import { ConflictError, UnavailableError } from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import type {
  CatalogStorePort,
  CoachRecord,
  RouteRecord,
  SeatRecord,
  StationRecord,
  TrainRecord,
} from '../application/catalog.service';
import type { RouteStopSpec } from '../domain/route';

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

interface StationDoc {
  _id: string;
  operatorId: string;
  code: string;
  name: string;
  city: string;
  status: 'active' | 'archived';
  version: number;
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

interface RouteDoc {
  _id: string;
  operatorId: string;
  code: string;
  name: string;
  stops: RouteStopSpec[];
  status: 'active' | 'archived';
  version: number;
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

interface TrainDoc {
  _id: string;
  operatorId: string;
  code: string;
  name: string;
  configuredSeatCount: number;
  status: 'active' | 'archived';
  version: number;
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

interface CoachDoc {
  _id: string;
  operatorId: string;
  trainId: string;
  code: string;
  sequence: number;
  seatClass: string;
  status: 'active' | 'archived';
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

interface SeatDoc {
  _id: string;
  operatorId: string;
  trainId: string;
  coachId: string;
  seatNumber: string;
  berthType: string;
  status: 'active' | 'archived';
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

export class MongoCatalogAdapter implements CatalogStorePort {
  constructor(private readonly mongoose: Mongoose) {}

  private get db() {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    return db;
  }

  private async writeAudit(
    entityType: string,
    entityId: string,
    action: string,
    actorId: string,
    operatorId: string,
  ): Promise<void> {
    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId,
      actorId,
      entityType,
      entityId,
      action,
      occurredAtUtc: new Date(),
    } as never);
  }

  async listStations(operatorId: string, limit: number): Promise<readonly StationRecord[]> {
    const docs = await this.db
      .collection<StationDoc>('stations')
      .find({ operatorId })
      .sort({ code: 1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      city: d.city,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    }));
  }

  async findStationById(operatorId: string, stationId: string): Promise<StationRecord | null> {
    const d = await this.db
      .collection<StationDoc>('stations')
      .findOne({ _id: stationId, operatorId });
    if (!d) return null;
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      city: d.city,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async createStation(record: StationRecord, actorId: string): Promise<StationRecord> {
    try {
      await this.db.collection('stations').insertOne({
        _id: record.id,
        operatorId: record.operatorId,
        code: record.code,
        name: record.name,
        city: record.city,
        status: record.status,
        version: record.version,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('STATION_CODE_EXISTS', 'Station code already exists for this operator.');
      }
      throw error;
    }
    await this.writeAudit('station', record.id, 'station.created', actorId, record.operatorId);
    return record;
  }

  async archiveStation(
    operatorId: string,
    stationId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<StationRecord | null> {
    const d = await this.db.collection<StationDoc>('stations').findOneAndUpdate(
      { _id: stationId, operatorId, version: expectedVersion },
      { $set: { status: 'archived', updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!d) return null;
    await this.writeAudit('station', stationId, 'station.archived', actorId, operatorId);
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      city: d.city,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async listRoutes(operatorId: string, limit: number): Promise<readonly RouteRecord[]> {
    const docs = await this.db
      .collection<RouteDoc>('routes')
      .find({ operatorId })
      .sort({ code: 1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      stops: d.stops,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    }));
  }

  async findRouteById(operatorId: string, routeId: string): Promise<RouteRecord | null> {
    const d = await this.db
      .collection<RouteDoc>('routes')
      .findOne({ _id: routeId, operatorId });
    if (!d) return null;
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      stops: d.stops,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async createRoute(record: RouteRecord, actorId: string): Promise<RouteRecord> {
    try {
      await this.db.collection('routes').insertOne({
        _id: record.id,
        operatorId: record.operatorId,
        code: record.code,
        name: record.name,
        stops: record.stops,
        status: record.status,
        version: record.version,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('ROUTE_CODE_EXISTS', 'Route code already exists for this operator.');
      }
      throw error;
    }
    await this.writeAudit('route', record.id, 'route.created', actorId, record.operatorId);
    return record;
  }

  async archiveRoute(
    operatorId: string,
    routeId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<RouteRecord | null> {
    const d = await this.db.collection<RouteDoc>('routes').findOneAndUpdate(
      { _id: routeId, operatorId, version: expectedVersion },
      { $set: { status: 'archived', updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!d) return null;
    await this.writeAudit('route', routeId, 'route.archived', actorId, operatorId);
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      stops: d.stops,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async listTrains(operatorId: string, limit: number): Promise<readonly TrainRecord[]> {
    const docs = await this.db
      .collection<TrainDoc>('trains')
      .find({ operatorId })
      .sort({ code: 1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      configuredSeatCount: d.configuredSeatCount,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    }));
  }

  async findTrainById(operatorId: string, trainId: string): Promise<TrainRecord | null> {
    const d = await this.db
      .collection<TrainDoc>('trains')
      .findOne({ _id: trainId, operatorId });
    if (!d) return null;
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      configuredSeatCount: d.configuredSeatCount,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async createTrain(record: TrainRecord, actorId: string): Promise<TrainRecord> {
    try {
      await this.db.collection('trains').insertOne({
        _id: record.id,
        operatorId: record.operatorId,
        code: record.code,
        name: record.name,
        configuredSeatCount: record.configuredSeatCount,
        status: record.status,
        version: record.version,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('TRAIN_CODE_EXISTS', 'Train code already exists for this operator.');
      }
      throw error;
    }
    await this.writeAudit('train', record.id, 'train.created', actorId, record.operatorId);
    return record;
  }

  async archiveTrain(
    operatorId: string,
    trainId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<TrainRecord | null> {
    const d = await this.db.collection<TrainDoc>('trains').findOneAndUpdate(
      { _id: trainId, operatorId, version: expectedVersion },
      { $set: { status: 'archived', updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!d) return null;
    await this.writeAudit('train', trainId, 'train.archived', actorId, operatorId);
    return {
      id: d._id,
      operatorId: d.operatorId,
      code: d.code,
      name: d.name,
      configuredSeatCount: d.configuredSeatCount,
      status: d.status,
      version: d.version,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async listCoaches(operatorId: string, trainId: string): Promise<readonly CoachRecord[]> {
    const docs = await this.db
      .collection<CoachDoc>('coaches')
      .find({ operatorId, trainId })
      .sort({ sequence: 1 })
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      trainId: d.trainId,
      code: d.code,
      sequence: d.sequence,
      seatClass: d.seatClass,
      status: d.status,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    }));
  }

  async findCoachById(
    operatorId: string,
    trainId: string,
    coachId: string,
  ): Promise<CoachRecord | null> {
    const d = await this.db
      .collection<CoachDoc>('coaches')
      .findOne({ _id: coachId, operatorId, trainId });
    if (!d) return null;
    return {
      id: d._id,
      operatorId: d.operatorId,
      trainId: d.trainId,
      code: d.code,
      sequence: d.sequence,
      seatClass: d.seatClass,
      status: d.status,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    };
  }

  async createCoach(record: CoachRecord, actorId: string): Promise<CoachRecord> {
    try {
      await this.db.collection('coaches').insertOne({
        _id: record.id,
        operatorId: record.operatorId,
        trainId: record.trainId,
        code: record.code,
        sequence: record.sequence,
        seatClass: record.seatClass,
        status: record.status,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('COACH_EXISTS', 'Coach code already exists on this train.');
      }
      throw error;
    }
    await this.writeAudit('coach', record.id, 'coach.created', actorId, record.operatorId);
    return record;
  }

  async listSeats(operatorId: string, trainId: string): Promise<readonly SeatRecord[]> {
    const docs = await this.db
      .collection<SeatDoc>('seats')
      .find({ operatorId, trainId })
      .sort({ seatNumber: 1 })
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      trainId: d.trainId,
      coachId: d.coachId,
      seatNumber: d.seatNumber,
      berthType: d.berthType,
      status: d.status,
      createdAtUtc: new Date(d.createdAtUtc).toISOString(),
      updatedAtUtc: new Date(d.updatedAtUtc).toISOString(),
    }));
  }

  async countActiveSeatsForTrain(operatorId: string, trainId: string): Promise<number> {
    return this.db
      .collection('seats')
      .countDocuments({ operatorId, trainId, status: 'active' });
  }

  async createSeats(records: readonly SeatRecord[], actorId: string): Promise<readonly SeatRecord[]> {
    if (records.length === 0) return [];
    try {
      await this.db.collection('seats').insertMany(
        records.map((r) => ({
          _id: r.id,
          operatorId: r.operatorId,
          trainId: r.trainId,
          coachId: r.coachId,
          seatNumber: r.seatNumber,
          berthType: r.berthType,
          status: r.status,
          createdAtUtc: new Date(r.createdAtUtc),
          updatedAtUtc: new Date(r.updatedAtUtc),
        })) as never[],
      );
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('SEAT_EXISTS', 'Duplicate seat number in coach.');
      }
      throw error;
    }
    const first = records[0];
    if (first) {
      await this.writeAudit('train', first.trainId, 'seats.created', actorId, first.operatorId);
    }
    return records;
  }
}
