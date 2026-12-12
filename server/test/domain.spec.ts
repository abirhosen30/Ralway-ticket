import { ForbiddenError, ConflictError, ValidationError } from '../src/shared/errors';
import {
  assertBookingAccess,
  resolveScopedOperatorId,
} from '../src/modules/identity/domain/auth-context';
import { assertCoachSeatCapacity } from '../src/modules/catalog/domain/capacity';
import { validateRouteStops } from '../src/modules/catalog/domain/route';
import {
  computeLegIndexes,
  doLegIndexesOverlap,
} from '../src/modules/inventory/domain/seat-allocation';
import {
  assertIdempotencyPayloadMatches,
  hashIdempotentPayload,
} from '../src/modules/bookings/domain/idempotency';
import {
  getOrCreateMongoConnection,
  resetMongoConnectionCacheForTests,
} from '../src/modules/platform/database/mongo-connection';

describe('identity/auth-context (RBAC, IDOR, tenancy)', () => {
  it('enforces operator scope and rejects cross-operator tampering (TC-007)', () => {
    const opA = { userId: 'u-op-a', role: 'operator' as const, operatorId: 'op-1' };
    expect(resolveScopedOperatorId(opA)).toBe('op-1');
    expect(resolveScopedOperatorId(opA, 'op-1')).toBe('op-1');
    expect(() => resolveScopedOperatorId(opA, 'op-2')).toThrow(ForbiddenError);

    const admin = { userId: 'u-admin', role: 'admin' as const, operatorId: null };
    expect(resolveScopedOperatorId(admin, 'op-2')).toBe('op-2');
    expect(() => resolveScopedOperatorId(admin)).toThrow(ForbiddenError);
  });

  it('prevents passenger IDOR across bookings (TC-008)', () => {
    const p1 = { userId: 'p-1', role: 'passenger' as const, operatorId: null };
    const p2 = { userId: 'p-2', role: 'passenger' as const, operatorId: null };
    const booking = { userId: 'p-1', operatorId: 'op-1' };

    expect(() => assertBookingAccess(p1, booking)).not.toThrow();
    expect(() => assertBookingAccess(p2, booking)).toThrow(ForbiddenError);
  });
});

describe('catalog/capacity & route invariants', () => {
  it('enforces data-driven seat capacity without hardcoded limits', () => {
    expect(() => assertCoachSeatCapacity(100, 75, 25)).not.toThrow();
    expect(() => assertCoachSeatCapacity(100, 80, 25)).toThrow(ValidationError);
    expect(() => assertCoachSeatCapacity(40, 20, 25)).toThrow(ValidationError);
  });

  it('validates contiguous route stops and monotonic offsets', () => {
    expect(() =>
      validateRouteStops([
        { stationId: 'DAC', sequence: 0, departureOffsetMinutes: 0, boardingAllowed: true, alightingAllowed: false },
        { stationId: 'BBJ', sequence: 1, arrivalOffsetMinutes: 105, departureOffsetMinutes: 110, boardingAllowed: true, alightingAllowed: true },
        { stationId: 'CGP', sequence: 2, arrivalOffsetMinutes: 330, boardingAllowed: false, alightingAllowed: true },
      ]),
    ).not.toThrow();

    expect(() =>
      validateRouteStops([
        { stationId: 'DAC', sequence: 0, boardingAllowed: true, alightingAllowed: false },
        { stationId: 'DAC', sequence: 1, boardingAllowed: false, alightingAllowed: true },
      ]),
    ).toThrow(ValidationError);
  });
});

describe('inventory/seat-allocation legIndexes (TC-003)', () => {
  it('detects overlapping vs non-overlapping route segments', () => {
    const seg0To2 = computeLegIndexes(0, 2, 'segment');
    const seg1To3 = computeLegIndexes(1, 3, 'segment');
    const seg0To1 = computeLegIndexes(0, 1, 'segment');
    const seg1To2 = computeLegIndexes(1, 2, 'segment');

    expect(seg0To2).toEqual([0, 1]);
    expect(doLegIndexesOverlap(seg0To2, seg1To3)).toBe(true);
    expect(doLegIndexesOverlap(seg0To1, seg1To2)).toBe(false);
    expect(computeLegIndexes(0, 2, 'whole_trip')).toEqual([0]);
  });
});

describe('bookings/idempotency (TC-004, TC-005)', () => {
  it('produces key-order-independent SHA-256 hashes and rejects mismatches', () => {
    const h1 = hashIdempotentPayload({ tripId: 't1', seatIds: ['s1'] });
    const h2 = hashIdempotentPayload({ seatIds: ['s1'], tripId: 't1' });
    const h3 = hashIdempotentPayload({ tripId: 't1', seatIds: ['s2'] });

    expect(h1).toBe(h2);
    expect(() => assertIdempotencyPayloadMatches(h1, h2)).not.toThrow();
    expect(() => assertIdempotencyPayloadMatches(h1, h3)).toThrow(ConflictError);
  });
});

describe('platform/database/mongo-connection', () => {
  afterEach(() => resetMongoConnectionCacheForTests());

  it('reuses a single connection promise across warm invocations', async () => {
    const connect = jest.fn().mockResolvedValue(undefined);
    const fakeMongoose = { connect, connection: { readyState: 0 } };

    await Promise.all([
      getOrCreateMongoConnection(fakeMongoose, {
        uri: 'mongodb://localhost:27017/test',
        dbName: 'test',
        isProduction: true,
      }),
      getOrCreateMongoConnection(fakeMongoose, {
        uri: 'mongodb://localhost:27017/test',
        dbName: 'test',
        isProduction: true,
      }),
    ]);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledWith(
      'mongodb://localhost:27017/test',
      expect.objectContaining({ autoIndex: false, dbName: 'test' }),
    );
  });
});
