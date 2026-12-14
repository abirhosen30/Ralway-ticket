import mongoose from 'mongoose';
import { ConflictError } from '../src/shared/errors';
import { generateUuidV7 } from '../src/shared/id';
import { AuthenticatedActor } from '../src/modules/identity/domain/auth-context';
import { BookingsService } from '../src/modules/bookings/application/bookings.service';
import { MongoBookingStoreAdapter } from '../src/modules/bookings/infrastructure/mongo-booking-store.adapter';

const uri = process.env.MONGODB_INTEGRATION_URI;
const dbName = process.env.MONGODB_INTEGRATION_DB_NAME ?? `railway_it_${Date.now()}`;

const describeIf = uri ? describe : describe.skip;

describeIf('MongoDB replica-set integration (real DB)', () => {
  beforeAll(async () => {
    await mongoose.connect(uri as string, { dbName, autoIndex: false });
    const db = mongoose.connection.db;
    if (!db) throw new Error('db unavailable');
    await db.collection('seat_allocations').createIndex(
      { tripId: 1, seatId: 1, legIndexes: 1 },
      {
        name: 'uniq_active_seat_allocation_per_leg',
        unique: true,
        partialFilterExpression: { status: { $in: ['held', 'active'] } },
      },
    );
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('rejects conflicting raw active allocations via the partial unique index (E11000)', async () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('db unavailable');
    const tripId = generateUuidV7();
    const seatId = generateUuidV7();
    const common = {
      operatorId: generateUuidV7(),
      tripId,
      seatId,
      fromStopSequence: 0,
      toStopSequence: 2,
      legIndexes: [0, 1],
      status: 'active',
      expiresAtUtc: null,
      allocatedAtUtc: new Date(),
      releasedAtUtc: null,
    };

    await db.collection('seat_allocations').insertOne({
      _id: generateUuidV7(),
      ...common,
      bookingId: generateUuidV7(),
    } as never);

    await expect(
      db.collection('seat_allocations').insertOne({
        _id: generateUuidV7(),
        ...common,
        bookingId: generateUuidV7(),
      } as never),
    ).rejects.toMatchObject({ code: 11000 });

    // A released allocation must not conflict with an active one.
    await expect(
      db.collection('seat_allocations').insertOne({
        _id: generateUuidV7(),
        ...common,
        status: 'released',
        bookingId: generateUuidV7(),
      } as never),
    ).resolves.toBeTruthy();
  });

  it('allows only one of two concurrent bookings for the same seat (service + ACID transaction)', async () => {
    const db = mongoose.connection.db;
    if (!db) throw new Error('db unavailable');

    const operatorId = generateUuidV7();
    const trainId = generateUuidV7();
    const tripId = generateUuidV7();
    const coachId = generateUuidV7();
    const seatId = generateUuidV7();

    await db.collection('trips').insertOne({
      _id: tripId,
      operatorId,
      trainId,
      trainCode: 'T-TEST',
      trainName: 'Integration Test Train',
      serviceDateDhaka: '2026-12-20',
      departureAtUtc: new Date('2026-12-20T02:00:00.000Z'),
      status: 'bookable',
      stops: [
        { sequence: 0, stationCode: 'AAA' },
        { sequence: 1, stationCode: 'BBB' },
      ],
    } as never);
    await db.collection('coaches').insertOne({
      _id: coachId,
      trainId,
      code: 'A',
    } as never);
    await db.collection('seats').insertOne({
      _id: seatId,
      trainId,
      coachId,
      seatNumber: '01',
      status: 'active',
    } as never);

    const store = new MongoBookingStoreAdapter(mongoose);
    const service = new BookingsService(store);

    const makeActor = (): AuthenticatedActor => ({
      userId: generateUuidV7(),
      role: 'passenger',
      operatorId: null,
    });
    const input = {
      tripId,
      fromStopSequence: 0,
      toStopSequence: 1,
      seatIds: [seatId],
      passengers: [{ seatId, fullName: 'Integration Passenger', identityFields: {} }],
    };

    const actorA = makeActor();
    const actorB = makeActor();
    const keyA = `idem-${generateUuidV7()}`;
    const keyB = `idem-${generateUuidV7()}`;
    const results = await Promise.allSettled([
      service.createBooking(actorA, keyA, input),
      service.createBooking(actorB, keyB, input),
    ]);

    type CreateResult = Awaited<ReturnType<BookingsService['createBooking']>>;
    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<CreateResult> => r.status === 'fulfilled',
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(fulfilled[0]?.value.status).toBe(201);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(ConflictError);
    expect(rejected[0]?.reason).toMatchObject({
      status: 409,
      code: 'INVENTORY_SEAT_ALREADY_ALLOCATED',
    });

    const activeAllocationFilter = { tripId, seatId, status: { $in: ['held', 'active'] } };
    expect(
      await db.collection('seat_allocations').find(activeAllocationFilter).toArray(),
    ).toHaveLength(1);

    // Replaying the winner's idempotency key returns the same booking and allocates no extra seat.
    const winnerActor = results[0]?.status === 'fulfilled' ? actorA : actorB;
    const winnerKey = results[0]?.status === 'fulfilled' ? keyA : keyB;
    const winnerBookingId = fulfilled[0]?.value.body.id;
    const replay = await service.createBooking(winnerActor, winnerKey, input);
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(winnerBookingId);
    expect(
      await db.collection('seat_allocations').find(activeAllocationFilter).toArray(),
    ).toHaveLength(1);
  });
});
