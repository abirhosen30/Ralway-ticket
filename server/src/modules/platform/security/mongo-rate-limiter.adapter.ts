import { Injectable } from '@nestjs/common';
import type { Mongoose } from 'mongoose';
import { UnavailableError } from '../../../shared/errors';
import { RateLimiterPort, RateLimitResult } from './rate-limiter.port';

/**
 * MongoDB-backed atomic rate limiter compatible with stateless Vercel functions
 * (docs/operations/environments-and-deployment.md §2).
 */
@Injectable()
export class MongoRateLimiterAdapter implements RateLimiterPort {
  constructor(private readonly mongoose: Mongoose) {}

  async consume(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    const nowMs = Date.now();
    const windowMs = windowSeconds * 1000;
    const windowBucket = Math.floor(nowMs / windowMs);
    const bucketKey = `${key}:${windowBucket}`;
    const expiresAt = new Date((windowBucket + 1) * windowMs);

    const collection = db.collection<{
      _id: string;
      count: number;
      expiresAt: Date;
    }>('rate_limits');

    const result = await collection.findOneAndUpdate(
      { _id: bucketKey },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt },
      },
      { upsert: true, returnDocument: 'after' },
    );

    const count = result?.count ?? 1;
    const allowed = count <= limit;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((expiresAt.getTime() - nowMs) / 1000),
    );

    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds,
    };
  }
}
