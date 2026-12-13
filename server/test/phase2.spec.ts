import { ConflictError, ForbiddenError, ValidationError } from '../src/shared/errors';
import { generateUuidV7 } from '../src/shared/id';
import {
  CatalogService,
  CatalogStorePort,
  CoachRecord,
  RouteRecord,
  SeatRecord,
  StationRecord,
  TrainRecord,
} from '../src/modules/catalog/application/catalog.service';
import {
  OperatorMembershipRecord,
  OperatorRecord,
  OperatorsService,
  OperatorsStorePort,
} from '../src/modules/operators/application/operators.service';
import { AuthenticatedActor } from '../src/modules/identity/domain/auth-context';

class InMemoryOperatorsStore implements OperatorsStorePort {
  private readonly operators = new Map<string, OperatorRecord>();
  private readonly memberships = new Map<string, OperatorMembershipRecord>();

  async listOperators(limit: number) {
    return [...this.operators.values()].slice(0, limit);
  }
  async findOperatorById(id: string) {
    return this.operators.get(id) ?? null;
  }
  async createOperator(record: OperatorRecord) {
    this.operators.set(record.id, record);
    return record;
  }
  async updateOperator(id: string, expectedVersion: number, patch: { name?: string }) {
    const existing = this.operators.get(id);
    if (!existing || existing.version !== expectedVersion) return null;
    const updated: OperatorRecord = {
      ...existing,
      name: patch.name ?? existing.name,
      version: existing.version + 1,
    };
    this.operators.set(id, updated);
    return updated;
  }
  async archiveOperator(id: string, expectedVersion: number) {
    const existing = this.operators.get(id);
    if (!existing || existing.version !== expectedVersion) return null;
    const archived: OperatorRecord = { ...existing, status: 'archived', version: existing.version + 1 };
    this.operators.set(id, archived);
    return archived;
  }
  async listMemberships(operatorId: string, limit: number) {
    return [...this.memberships.values()]
      .filter((m) => m.operatorId === operatorId)
      .slice(0, limit);
  }
  async createMembership(record: OperatorMembershipRecord) {
    this.memberships.set(record.id, record);
    return record;
  }
  async revokeMembership(operatorId: string, membershipId: string) {
    const existing = this.memberships.get(membershipId);
    if (!existing || existing.operatorId !== operatorId) return null;
    const revoked: OperatorMembershipRecord = { ...existing, status: 'revoked' };
    this.memberships.set(membershipId, revoked);
    return revoked;
  }
}

class InMemoryCatalogStore implements CatalogStorePort {
  private readonly stations = new Map<string, StationRecord>();
  private readonly routes = new Map<string, RouteRecord>();
  private readonly trains = new Map<string, TrainRecord>();
  private readonly coaches = new Map<string, CoachRecord>();
  private readonly seats: SeatRecord[] = [];

  async listStations(operatorId: string, limit: number) {
    return [...this.stations.values()].filter((s) => s.operatorId === operatorId).slice(0, limit);
  }
  async findStationById(operatorId: string, stationId: string) {
    const s = this.stations.get(stationId);
    return s && s.operatorId === operatorId ? s : null;
  }
  async createStation(record: StationRecord) {
    this.stations.set(record.id, record);
    return record;
  }
  async archiveStation(operatorId: string, stationId: string, expectedVersion: number) {
    const s = this.stations.get(stationId);
    if (!s || s.operatorId !== operatorId || s.version !== expectedVersion) return null;
    const updated: StationRecord = { ...s, status: 'archived', version: s.version + 1 };
    this.stations.set(stationId, updated);
    return updated;
  }
  async listRoutes(operatorId: string, limit: number) {
    return [...this.routes.values()].filter((r) => r.operatorId === operatorId).slice(0, limit);
  }
  async findRouteById(operatorId: string, routeId: string) {
    const r = this.routes.get(routeId);
    return r && r.operatorId === operatorId ? r : null;
  }
  async createRoute(record: RouteRecord) {
    this.routes.set(record.id, record);
    return record;
  }
  async archiveRoute(operatorId: string, routeId: string, expectedVersion: number) {
    const r = this.routes.get(routeId);
    if (!r || r.operatorId !== operatorId || r.version !== expectedVersion) return null;
    const updated: RouteRecord = { ...r, status: 'archived', version: r.version + 1 };
    this.routes.set(routeId, updated);
    return updated;
  }
  async listTrains(operatorId: string, limit: number) {
    return [...this.trains.values()].filter((t) => t.operatorId === operatorId).slice(0, limit);
  }
  async findTrainById(operatorId: string, trainId: string) {
    const t = this.trains.get(trainId);
    return t && t.operatorId === operatorId ? t : null;
  }
  async createTrain(record: TrainRecord) {
    this.trains.set(record.id, record);
    return record;
  }
  async archiveTrain(operatorId: string, trainId: string, expectedVersion: number) {
    const t = this.trains.get(trainId);
    if (!t || t.operatorId !== operatorId || t.version !== expectedVersion) return null;
    const updated: TrainRecord = { ...t, status: 'archived', version: t.version + 1 };
    this.trains.set(trainId, updated);
    return updated;
  }
  async listCoaches(operatorId: string, trainId: string) {
    return [...this.coaches.values()].filter(
      (c) => c.operatorId === operatorId && c.trainId === trainId,
    );
  }
  async findCoachById(operatorId: string, trainId: string, coachId: string) {
    const c = this.coaches.get(coachId);
    return c && c.operatorId === operatorId && c.trainId === trainId ? c : null;
  }
  async createCoach(record: CoachRecord) {
    this.coaches.set(record.id, record);
    return record;
  }
  async listSeats(operatorId: string, trainId: string) {
    return this.seats.filter((s) => s.operatorId === operatorId && s.trainId === trainId);
  }
  async countActiveSeatsForTrain(operatorId: string, trainId: string) {
    return this.seats.filter(
      (s) => s.operatorId === operatorId && s.trainId === trainId && s.status === 'active',
    ).length;
  }
  async createSeats(records: readonly SeatRecord[]) {
    this.seats.push(...records);
    return records;
  }
}

describe('Phase 2 Operators & Catalog', () => {
  it('enforces optimistic version locking on operator updates and membership revocation', async () => {
    const service = new OperatorsService(new InMemoryOperatorsStore());
    const adminId = generateUuidV7();
    const op = await service.createOperator({ code: 'br', name: 'Bangladesh Railway' }, adminId);
    expect(op.code).toBe('BR');

    await expect(
      service.updateOperator(op.id, { version: 99, name: 'Stale' }, adminId),
    ).rejects.toThrow(ConflictError);

    const membership = await service.assignMembership(op.id, generateUuidV7(), adminId);
    expect(membership.status).toBe('active');
    const revoked = await service.revokeMembership(op.id, membership.id, adminId);
    expect(revoked.status).toBe('revoked');
  });

  it('enforces cross-operator isolation and data-driven seat capacity in catalog', async () => {
    const service = new CatalogService(new InMemoryCatalogStore());
    const op1 = generateUuidV7();
    const op2 = generateUuidV7();
    const staffActor: AuthenticatedActor = {
      userId: generateUuidV7(),
      role: 'operator',
      operatorId: op1,
    };

    await expect(
      service.createStation(staffActor, {
        operatorId: op2,
        code: 'DAC',
        name: 'Dhaka',
        city: 'Dhaka',
      }),
    ).rejects.toThrow(ForbiddenError);

    const train = await service.createTrain(staffActor, {
      code: '701',
      name: 'Suborno Express',
      configuredSeatCount: 2,
    });
    const coach = await service.createCoach(staffActor, train.id, {
      code: 'KA',
      sequence: 1,
      seatClass: 'SNIGDHA',
    });

    await expect(
      service.createSeats(staffActor, train.id, {
        coachId: coach.id,
        seats: [
          { seatNumber: 'A1', berthType: 'seat' },
          { seatNumber: 'A2', berthType: 'seat' },
          { seatNumber: 'A3', berthType: 'seat' },
        ],
      }),
    ).rejects.toThrow(ValidationError);
  });
});
