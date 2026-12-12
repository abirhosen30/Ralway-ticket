import mongoose from 'mongoose';
import { parseEnv } from '../src/modules/platform/config/env.schema';

/**
 * Versioned index management script (AGENTS.md §5.9, docs/04-database-design.md §5).
 * Run explicitly during deployments; autoIndex is disabled in production.
 */
async function createIndexes(): Promise<void> {
  const env = parseEnv();
  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME,
    autoIndex: false,
  });

  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB database handle unavailable.');
  }

  // Atomic double-booking prevention: multikey partial unique index (ADR-0004)
  await db.collection('seat_allocations').createIndex(
    { tripId: 1, seatId: 1, legIndexes: 1 },
    {
      name: 'uniq_active_seat_allocation_per_leg',
      unique: true,
      partialFilterExpression: { status: { $in: ['held', 'active'] } },
    },
  );
  await db.collection('seat_allocations').createIndex({ bookingId: 1 });
  await db.collection('seat_allocations').createIndex({ tripId: 1, status: 1 });

  // Idempotency & bookings
  await db.collection('idempotency_keys').createIndex(
    { actorId: 1, operation: 1, key: 1 },
    { name: 'uniq_idempotency_actor_op_key', unique: true },
  );
  await db.collection('bookings').createIndex({ reference: 1 }, { unique: true });
  await db.collection('bookings').createIndex({ userId: 1, createdAtUtc: -1 });
  await db.collection('bookings').createIndex({ operatorId: 1, tripId: 1, status: 1 });

  // Trips & catalog
  await db.collection('trips').createIndex({
    status: 1,
    serviceDateDhaka: 1,
    stopStationIds: 1,
  });
  await db.collection('trips').createIndex({
    operatorId: 1,
    serviceDateDhaka: 1,
    routeId: 1,
  });
  await db.collection('stations').createIndex({ operatorId: 1, code: 1 }, { unique: true });
  await db.collection('routes').createIndex({ operatorId: 1, code: 1 }, { unique: true });
  await db.collection('trains').createIndex({ operatorId: 1, code: 1 }, { unique: true });

  // Audit & outbox
  await db
    .collection('audit_events')
    .createIndex({ entityType: 1, entityId: 1, occurredAtUtc: -1 });
  await db
    .collection('notification_outbox')
    .createIndex({ status: 1, nextAttemptAtUtc: 1 });

  // Rate limits TTL cleanup
  await db
    .collection('rate_limits')
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

  await mongoose.disconnect();
}

if (require.main === module) {
  createIndexes().catch((error: unknown) => {
    process.stderr.write(`Index migration failed: ${String(error)}\n`);
    process.exit(1);
  });
}
