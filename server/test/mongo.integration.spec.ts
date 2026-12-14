import mongoose from 'mongoose';
import { generateUuidV7 } from '../src/shared/id';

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

  it('rejects conflicting active seat allocations (transaction + partial unique index)', async () => {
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

    await db.collection('seat_allocations').insertOne({ _id: generateUuidV7(), ...common, bookingId: generateUuidV7() } as never);

    await expect(
      db.collection('seat_allocations').insertOne({ _id: generateUuidV7(), ...common, bookingId: generateUuidV7() } as never),
    ).rejects.toMatchObject({ code: 11000 });

    // released allocation should not conflict
    await expect(
      db.collection('seat_allocations').insertOne({
        _id: generateUuidV7(),
        ...common,
        status: 'released',
        bookingId: generateUuidV7(),
      } as never),
    ).resolves.toBeTruthy();
  });
});
