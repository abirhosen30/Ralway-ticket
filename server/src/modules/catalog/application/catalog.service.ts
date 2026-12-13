import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  ConflictError,
  NotFoundError,
} from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import {
  AuthenticatedActor,
  resolveScopedOperatorId,
} from '../../identity/domain/auth-context';
import { assertCoachSeatCapacity } from '../domain/capacity';
import { RouteStopSpec, validateRouteStops } from '../domain/route';

export interface StationRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly code: string;
  readonly name: string;
  readonly city: string;
  readonly status: 'active' | 'archived';
  readonly version: number;
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface RouteRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly code: string;
  readonly name: string;
  readonly stops: readonly RouteStopSpec[];
  readonly status: 'active' | 'archived';
  readonly version: number;
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface TrainRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly code: string;
  readonly name: string;
  readonly configuredSeatCount: number;
  readonly status: 'active' | 'archived';
  readonly version: number;
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface CoachRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly trainId: string;
  readonly code: string;
  readonly sequence: number;
  readonly seatClass: string;
  readonly status: 'active' | 'archived';
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface SeatRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly trainId: string;
  readonly coachId: string;
  readonly seatNumber: string;
  readonly berthType: string;
  readonly status: 'active' | 'archived';
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface CatalogStorePort {
  listStations(operatorId: string, limit: number): Promise<readonly StationRecord[]>;
  findStationById(operatorId: string, stationId: string): Promise<StationRecord | null>;
  createStation(record: StationRecord, actorId: string): Promise<StationRecord>;
  archiveStation(
    operatorId: string,
    stationId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<StationRecord | null>;

  listRoutes(operatorId: string, limit: number): Promise<readonly RouteRecord[]>;
  findRouteById(operatorId: string, routeId: string): Promise<RouteRecord | null>;
  createRoute(record: RouteRecord, actorId: string): Promise<RouteRecord>;
  archiveRoute(
    operatorId: string,
    routeId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<RouteRecord | null>;

  listTrains(operatorId: string, limit: number): Promise<readonly TrainRecord[]>;
  findTrainById(operatorId: string, trainId: string): Promise<TrainRecord | null>;
  createTrain(record: TrainRecord, actorId: string): Promise<TrainRecord>;
  archiveTrain(
    operatorId: string,
    trainId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<TrainRecord | null>;

  listCoaches(operatorId: string, trainId: string): Promise<readonly CoachRecord[]>;
  findCoachById(operatorId: string, trainId: string, coachId: string): Promise<CoachRecord | null>;
  createCoach(record: CoachRecord, actorId: string): Promise<CoachRecord>;

  listSeats(operatorId: string, trainId: string): Promise<readonly SeatRecord[]>;
  countActiveSeatsForTrain(operatorId: string, trainId: string): Promise<number>;
  createSeats(records: readonly SeatRecord[], actorId: string): Promise<readonly SeatRecord[]>;
}

export const CATALOG_STORE = Symbol('CATALOG_STORE');

@Injectable()
export class CatalogService {
  constructor(
    @Optional() @Inject(CATALOG_STORE) private readonly store?: CatalogStorePort,
  ) {}

  private requireStore(): CatalogStorePort {
    if (!this.store) {
      throw new ConflictError('SERVICE_UNAVAILABLE', 'Catalog store is not configured.');
    }
    return this.store;
  }

  async listStations(actor: AuthenticatedActor, requestedOperatorId: string | undefined, limit: number) {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const data = this.store ? await this.store.listStations(operatorId, limit) : [];
    return { data, meta: { limit, nextCursor: null, hasMore: data.length >= limit } };
  }

  async createStation(
    actor: AuthenticatedActor,
    input: { readonly operatorId?: string; readonly code: string; readonly name: string; readonly city: string },
  ): Promise<StationRecord> {
    const operatorId = resolveScopedOperatorId(actor, input.operatorId);
    const store = this.requireStore();
    const now = new Date().toISOString();
    return store.createStation(
      {
        id: generateUuidV7(),
        operatorId,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        city: input.city.trim(),
        status: 'active',
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
      },
      actor.userId,
    );
  }

  async archiveStation(
    actor: AuthenticatedActor,
    stationId: string,
    expectedVersion: number,
    requestedOperatorId?: string,
  ): Promise<StationRecord> {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const store = this.requireStore();
    const existing = await store.findStationById(operatorId, stationId);
    if (!existing) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Station not found.');
    }
    const archived = await store.archiveStation(operatorId, stationId, expectedVersion, actor.userId);
    if (!archived) {
      throw new ConflictError('CONFLICT_VERSION', 'Station was modified concurrently.');
    }
    return archived;
  }

  async listRoutes(actor: AuthenticatedActor, requestedOperatorId: string | undefined, limit: number) {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const data = this.store ? await this.store.listRoutes(operatorId, limit) : [];
    return { data, meta: { limit, nextCursor: null, hasMore: data.length >= limit } };
  }

  async createRoute(
    actor: AuthenticatedActor,
    input: {
      readonly operatorId?: string;
      readonly code: string;
      readonly name: string;
      readonly stops: readonly RouteStopSpec[];
    },
  ): Promise<RouteRecord> {
    const operatorId = resolveScopedOperatorId(actor, input.operatorId);
    validateRouteStops(input.stops);
    const store = this.requireStore();
    const now = new Date().toISOString();
    return store.createRoute(
      {
        id: generateUuidV7(),
        operatorId,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        stops: [...input.stops].sort((a, b) => a.sequence - b.sequence),
        status: 'active',
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
      },
      actor.userId,
    );
  }

  async archiveRoute(
    actor: AuthenticatedActor,
    routeId: string,
    expectedVersion: number,
    requestedOperatorId?: string,
  ): Promise<RouteRecord> {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const store = this.requireStore();
    const existing = await store.findRouteById(operatorId, routeId);
    if (!existing) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Route not found.');
    }
    const archived = await store.archiveRoute(operatorId, routeId, expectedVersion, actor.userId);
    if (!archived) {
      throw new ConflictError('CONFLICT_VERSION', 'Route was modified concurrently.');
    }
    return archived;
  }

  async listTrains(actor: AuthenticatedActor, requestedOperatorId: string | undefined, limit: number) {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const data = this.store ? await this.store.listTrains(operatorId, limit) : [];
    return { data, meta: { limit, nextCursor: null, hasMore: data.length >= limit } };
  }

  async createTrain(
    actor: AuthenticatedActor,
    input: {
      readonly operatorId?: string;
      readonly code: string;
      readonly name: string;
      readonly configuredSeatCount: number;
    },
  ): Promise<TrainRecord> {
    const operatorId = resolveScopedOperatorId(actor, input.operatorId);
    assertCoachSeatCapacity(input.configuredSeatCount, 0, 1);
    const store = this.requireStore();
    const now = new Date().toISOString();
    return store.createTrain(
      {
        id: generateUuidV7(),
        operatorId,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        configuredSeatCount: input.configuredSeatCount,
        status: 'active',
        version: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
      },
      actor.userId,
    );
  }

  async listCoaches(actor: AuthenticatedActor, trainId: string, requestedOperatorId?: string) {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const store = this.requireStore();
    const train = await store.findTrainById(operatorId, trainId);
    if (!train) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Train not found.');
    }
    const data = await store.listCoaches(operatorId, trainId);
    return { data };
  }

  async createCoach(
    actor: AuthenticatedActor,
    trainId: string,
    input: {
      readonly operatorId?: string;
      readonly code: string;
      readonly sequence: number;
      readonly seatClass: string;
    },
  ): Promise<CoachRecord> {
    const operatorId = resolveScopedOperatorId(actor, input.operatorId);
    const store = this.requireStore();
    const train = await store.findTrainById(operatorId, trainId);
    if (!train) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Train not found.');
    }
    const now = new Date().toISOString();
    return store.createCoach(
      {
        id: generateUuidV7(),
        operatorId,
        trainId,
        code: input.code.trim().toUpperCase(),
        sequence: input.sequence,
        seatClass: input.seatClass.trim(),
        status: 'active',
        createdAtUtc: now,
        updatedAtUtc: now,
      },
      actor.userId,
    );
  }

  async listSeats(actor: AuthenticatedActor, trainId: string, requestedOperatorId?: string) {
    const operatorId = resolveScopedOperatorId(actor, requestedOperatorId);
    const store = this.requireStore();
    const train = await store.findTrainById(operatorId, trainId);
    if (!train) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Train not found.');
    }
    const data = await store.listSeats(operatorId, trainId);
    return { data };
  }

  async createSeats(
    actor: AuthenticatedActor,
    trainId: string,
    input: {
      readonly operatorId?: string;
      readonly coachId: string;
      readonly seats: readonly { readonly seatNumber: string; readonly berthType: string }[];
    },
  ): Promise<{ readonly data: readonly SeatRecord[] }> {
    const operatorId = resolveScopedOperatorId(actor, input.operatorId);
    const store = this.requireStore();
    const train = await store.findTrainById(operatorId, trainId);
    if (!train) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Train not found.');
    }
    const coach = await store.findCoachById(operatorId, trainId, input.coachId);
    if (!coach) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Coach not found.');
    }

    const existingCount = await store.countActiveSeatsForTrain(operatorId, trainId);
    assertCoachSeatCapacity(train.configuredSeatCount, existingCount, input.seats.length);

    const now = new Date().toISOString();
    const records: SeatRecord[] = input.seats.map((seat) => ({
      id: generateUuidV7(),
      operatorId,
      trainId,
      coachId: input.coachId,
      seatNumber: seat.seatNumber.trim().toUpperCase(),
      berthType: seat.berthType.trim(),
      status: 'active',
      createdAtUtc: now,
      updatedAtUtc: now,
    }));

    const created = await store.createSeats(records, actor.userId);
    return { data: created };
  }
}
