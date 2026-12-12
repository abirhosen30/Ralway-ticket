import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ConflictError } from '../src/shared/errors';
import { generateUuidV7 } from '../src/shared/id';
import { APP_ENV } from '../src/modules/platform/config/env.schema';
import { ProblemDetailsFilter } from '../src/modules/platform/http/problem-details.filter';
import { QuerySanitizerPipe } from '../src/modules/platform/http/query-sanitizer.pipe';
import { JsonLoggerService } from '../src/modules/platform/logging/json-logger.service';
import { SESSION_VERIFIER } from '../src/modules/identity/api/auth.guard';
import { AuthenticatedActor } from '../src/modules/identity/domain/auth-context';
import {
  TRIP_READ_PORT,
  TripReadPort,
} from '../src/modules/scheduling/application/trips.service';
import {
  BOOKING_STORE,
  BookingRecord,
  BookingStorePort,
  IdempotencyRecord,
} from '../src/modules/bookings/application/bookings.service';

const STATION_DAC = generateUuidV7(1_700_000_000_001);
const STATION_CGP = generateUuidV7(1_700_000_000_002);
const TRIP_ID = generateUuidV7(1_700_000_000_010);
const COACH_ID = generateUuidV7(1_700_000_000_020);
const SEAT_1 = generateUuidV7(1_700_000_000_031);
const SEAT_2 = generateUuidV7(1_700_000_000_032);
const OPERATOR_ID = generateUuidV7(1_700_000_000_040);

class InMemoryTestStore implements TripReadPort, BookingStorePort {
  private readonly bookings = new Map<string, BookingRecord>();
  private readonly idempotency = new Map<string, IdempotencyRecord>();
  private readonly allocations: Array<{
    tripId: string;
    seatId: string;
    bookingId: string;
    legIndexes: readonly number[];
    status: 'held' | 'active' | 'released' | 'expired';
  }> = [];

  async findBookableTrips() {
    return [await this.findTripById(TRIP_ID)].filter((t): t is NonNullable<typeof t> => t !== null);
  }

  async findTripById(tripId: string) {
    if (tripId !== TRIP_ID) return null;
    return {
      id: TRIP_ID,
      operatorId: OPERATOR_ID,
      routeId: generateUuidV7(),
      trainId: generateUuidV7(),
      trainCode: '701',
      trainName: 'Suborno Express',
      serviceDateDhaka: '2026-12-20',
      departureAtUtc: '2026-12-20T01:00:00.000Z',
      capacity: 100,
      status: 'bookable' as const,
      stops: [
        {
          sequence: 0,
          stationId: STATION_DAC,
          stationCode: 'DAC',
          departureAtUtc: '2026-12-20T01:00:00.000Z',
          boardingAllowed: true,
          alightingAllowed: false,
        },
        {
          sequence: 1,
          stationId: STATION_CGP,
          stationCode: 'CGP',
          arrivalAtUtc: '2026-12-20T06:30:00.000Z',
          boardingAllowed: false,
          alightingAllowed: true,
        },
      ],
    };
  }

  async listTrainSeats() {
    return [
      {
        seatId: SEAT_1,
        coachId: COACH_ID,
        coachCode: 'KA',
        coachSequence: 1,
        seatClass: 'SNIGDHA',
        seatNumber: '12',
        berthType: 'CHAIR',
      },
      {
        seatId: SEAT_2,
        coachId: COACH_ID,
        coachCode: 'KA',
        coachSequence: 1,
        seatClass: 'SNIGDHA',
        seatNumber: '13',
        berthType: 'CHAIR',
      },
    ];
  }

  async listActiveAllocations(tripId: string) {
    return this.allocations.filter((a) => a.tripId === tripId);
  }

  async runInTransaction<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  async findIdempotency(actorId: string, operation: string, key: string) {
    return this.idempotency.get(`${actorId}:${operation}:${key}`) ?? null;
  }

  async saveIdempotency(record: IdempotencyRecord) {
    this.idempotency.set(`${record.actorId}:${record.operation}:${record.key}`, record);
  }

  async findBookableTripForBooking(tripId: string) {
    return this.findTripById(tripId);
  }

  async findSeatSnapshots(_tripId: string, seatIds: readonly string[]) {
    const catalog = await this.listTrainSeats();
    return catalog
      .filter((s) => seatIds.includes(s.seatId))
      .map((s) => ({
        seatId: s.seatId,
        seatNumber: s.seatNumber,
        coachCode: s.coachCode,
        farePoisha: 55000,
      }));
  }

  async allocateSeatsOrThrowConflict(input: {
    tripId: string;
    bookingId: string;
    legIndexes: readonly number[];
    seatIds: readonly string[];
  }) {
    for (const seatId of input.seatIds) {
      const collision = this.allocations.some(
        (a) =>
          a.tripId === input.tripId &&
          a.seatId === seatId &&
          (a.status === 'active' || a.status === 'held') &&
          a.legIndexes.some((l) => input.legIndexes.includes(l)),
      );
      if (collision) {
        throw new ConflictError(
          'INVENTORY_SEAT_ALREADY_ALLOCATED',
          'One or more selected seats are already allocated.',
        );
      }
    }
    for (const seatId of input.seatIds) {
      this.allocations.push({
        tripId: input.tripId,
        seatId,
        bookingId: input.bookingId,
        legIndexes: input.legIndexes,
        status: 'active',
      });
    }
  }

  async insertBooking(booking: BookingRecord) {
    this.bookings.set(booking.id, booking);
  }

  async findBookingById(bookingId: string) {
    return this.bookings.get(bookingId) ?? null;
  }

  async listBookingsForActor(actor: AuthenticatedActor, limit: number) {
    return [...this.bookings.values()]
      .filter((b) =>
        actor.role === 'admin'
          ? true
          : actor.role === 'operator'
            ? b.operatorId === actor.operatorId
            : b.userId === actor.userId,
      )
      .slice(0, limit);
  }

  async cancelBookingAndReleaseSeats(
    bookingId: string,
    reason: string | null,
    cancelledAtUtc: string,
  ) {
    const existing = this.bookings.get(bookingId)!;
    const releasedSeatIds: string[] = [];
    for (const alloc of this.allocations) {
      if (alloc.bookingId === bookingId && alloc.status === 'active') {
        alloc.status = 'released';
        releasedSeatIds.push(alloc.seatId);
      }
    }
    const updated: BookingRecord = {
      ...existing,
      status: 'cancelled',
      cancelledAtUtc,
      cancellationReason: reason,
    };
    this.bookings.set(bookingId, updated);
    return { releasedSeatIds, updated };
  }

  async appendAuditAndOutbox() {}
}

describe('API HTTP Integration (Supertest)', () => {
  let app: INestApplication;
  const store = new InMemoryTestStore();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(APP_ENV)
      .useValue({
        NODE_ENV: 'test',
        PORT: 4000,
        MONGODB_URI: 'mongodb://localhost:27017/test',
        MONGODB_DB_NAME: 'test',
        BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
        BETTER_AUTH_URL: 'http://localhost:4000',
        CLIENT_ORIGIN: 'http://localhost:3000',
        CRON_SECRET: 'cron-secret-value-123',
        LOG_LEVEL: 'error',
        allowedOrigins: ['http://localhost:3000'],
      })
      .overrideProvider(SESSION_VERIFIER)
      .useValue({
        verifyRequest: async (headers: Record<string, string | string[] | undefined>) => {
          const testActor = headers['x-test-actor'];
          if (testActor === 'passenger-1') {
            return { userId: 'p-1', role: 'passenger', operatorId: null };
          }
          if (testActor === 'passenger-2') {
            return { userId: 'p-2', role: 'passenger', operatorId: null };
          }
          return null;
        },
      })
      .overrideProvider(TRIP_READ_PORT)
      .useValue(store)
      .overrideProvider(BOOKING_STORE)
      .useValue(store)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new QuerySanitizerPipe());
    app.useGlobalFilters(new ProblemDetailsFilter(app.get(JsonLoggerService)));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves health probes', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(live.status).toBe(200);
    expect(live.body.status).toBe('ok');

    const ready = await request(app.getHttpServer()).get('/api/v1/health/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.status).toBe('degraded');
  });

  it('searches trips publicly and rejects $ injection & same-station queries', async () => {
    const ok = await request(app.getHttpServer()).get(
      `/api/v1/trips?originStationId=${STATION_DAC}&destinationStationId=${STATION_CGP}&serviceDateDhaka=2026-12-20`,
    );
    expect(ok.status).toBe(200);
    expect(ok.body.data).toHaveLength(1);
    expect(ok.body.data[0].advisoryAvailableSeats).toBe(100);

    const sameStation = await request(app.getHttpServer()).get(
      `/api/v1/trips?originStationId=${STATION_DAC}&destinationStationId=${STATION_DAC}&serviceDateDhaka=2026-12-20`,
    );
    expect(sameStation.status).toBe(422);
    expect(sameStation.body.code).toBe('INVALID_ROUTE_STOPS');

    const injection = await request(app.getHttpServer()).get(
      `/api/v1/trips?originStationId[$ne]=${STATION_DAC}`,
    );
    expect(injection.status).toBe(400);
    expect(injection.body.code).toBe('UNSAFE_QUERY_KEY');
  });

  it('enforces auth, idempotency, concurrent conflict (409), IDOR, and no-refund cancel', async () => {
    const unauth = await request(app.getHttpServer()).post('/api/v1/bookings').send({});
    expect(unauth.status).toBe(401);

    const payload = {
      tripId: TRIP_ID,
      fromStopSequence: 0,
      toStopSequence: 1,
      seatIds: [SEAT_1],
      passengers: [{ seatId: SEAT_1, fullName: 'Rahim Uddin' }],
    };

    const idemKey = generateUuidV7();
    const created = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-actor', 'passenger-1')
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(created.status).toBe(201);
    expect(created.body.paymentRequired).toBe(false);
    expect(created.body.totalPoisha).toBe(55000);
    const bookingId = created.body.id as string;

    // Idempotent replay returns identical booking
    const replay = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-actor', 'passenger-1')
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(bookingId);

    // Altered payload with same key -> 409 mismatch
    const mismatch = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-actor', 'passenger-1')
      .set('Idempotency-Key', idemKey)
      .send({
        ...payload,
        seatIds: [SEAT_2],
        passengers: [{ seatId: SEAT_2, fullName: 'Rahim Uddin' }],
      });
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');

    // Concurrent/second passenger attempting SEAT_1 -> 409 seat conflict
    const conflict = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-actor', 'passenger-2')
      .set('Idempotency-Key', generateUuidV7())
      .send(payload);
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('INVENTORY_SEAT_ALREADY_ALLOCATED');

    // Passenger 2 cannot view Passenger 1 booking (IDOR)
    const idor = await request(app.getHttpServer())
      .get(`/api/v1/bookings/${bookingId}`)
      .set('x-test-actor', 'passenger-2');
    expect(idor.status).toBe(403);

    // Cancel booking atomically -> refundIssued: false, then SEAT_1 is bookable again
    const cancelled = await request(app.getHttpServer())
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('x-test-actor', 'passenger-1')
      .set('Idempotency-Key', generateUuidV7())
      .send({ reason: 'Plans changed' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.refundIssued).toBe(false);
    expect(cancelled.body.releasedSeatIds).toEqual([SEAT_1]);

    const rebooked = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-actor', 'passenger-2')
      .set('Idempotency-Key', generateUuidV7())
      .send(payload);
    expect(rebooked.status).toBe(201);
  });
});
