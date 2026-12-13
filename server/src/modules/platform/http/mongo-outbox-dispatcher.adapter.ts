import type { Mongoose } from 'mongoose';
import { UnavailableError } from '../../../shared/errors';

export interface OutboxDispatchSummary {
  readonly processedCount: number;
  readonly succeededCount: number;
  readonly failedCount: number;
  readonly executedAtUtc: string;
}

export interface OutboxDispatcherPort {
  dispatchPending(limit?: number): Promise<OutboxDispatchSummary>;
}

export const OUTBOX_DISPATCHER = Symbol('OUTBOX_DISPATCHER');

interface OutboxDoc {
  _id: string;
  eventType: string;
  payload: Record<string, unknown>;
  attemptCount: number;
  status: 'pending' | 'processing' | 'retry' | 'sent' | 'dead_letter';
}

const MAX_ATTEMPTS = 5;

/**
 * Atomic notification_outbox claim/retry worker (ADR-0007, T-401).
 * Actual email/SMS provider transport remains gated on Q-008.
 */
export class MongoOutboxDispatcherAdapter implements OutboxDispatcherPort {
  constructor(private readonly mongoose: Mongoose) {}

  async dispatchPending(limit = 20): Promise<OutboxDispatchSummary> {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }

    let processedCount = 0;
    let succeededCount = 0;
    let failedCount = 0;

    for (let i = 0; i < limit; i++) {
      const now = new Date();
      const claimed = await db.collection<OutboxDoc>('notification_outbox').findOneAndUpdate(
        {
          status: { $in: ['pending', 'retry'] },
          nextAttemptAtUtc: { $lte: now },
        },
        {
          $set: { status: 'processing', lockedAtUtc: now },
        },
        {
          sort: { nextAttemptAtUtc: 1 },
          returnDocument: 'after',
        },
      );

      if (!claimed) {
        break;
      }

      processedCount++;
      try {
        // TODO(Q-008): Invoke approved SMS/email provider adapter when Q-008 is finalized.
        await db.collection<OutboxDoc>('notification_outbox').updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: 'sent',
              sentAtUtc: new Date(),
              lockedAtUtc: null,
            },
          },
        );
        succeededCount++;
      } catch {
        const nextAttempt = (claimed.attemptCount ?? 0) + 1;
        const isDead = nextAttempt >= MAX_ATTEMPTS;
        const backoffMs = Math.min(3_600_000, 30_000 * 2 ** (nextAttempt - 1));
        await db.collection<OutboxDoc>('notification_outbox').updateOne(
          { _id: claimed._id },
          {
            $set: {
              status: isDead ? 'dead_letter' : 'retry',
              attemptCount: nextAttempt,
              nextAttemptAtUtc: new Date(Date.now() + backoffMs),
              lockedAtUtc: null,
            },
          },
        );
        failedCount++;
      }
    }

    return {
      processedCount,
      succeededCount,
      failedCount,
      executedAtUtc: new Date().toISOString(),
    };
  }
}
