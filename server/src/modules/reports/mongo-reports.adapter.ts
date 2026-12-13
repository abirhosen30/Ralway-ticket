import type { Mongoose } from 'mongoose';
import { UnavailableError } from '../../shared/errors';
import { dhakaDateToUtcRange } from '../../shared/time';

export interface BookingsSummaryQuery {
  readonly fromDateDhaka: string;
  readonly toDateDhaka: string;
  readonly operatorId?: string;
}

export interface BookingsSummaryResult {
  readonly totalBookings: number;
  readonly confirmedBookings: number;
  readonly cancelledBookings: number;
}

export interface ReportsStorePort {
  getBookingsSummary(query: BookingsSummaryQuery): Promise<BookingsSummaryResult>;
}

export const REPORTS_STORE = Symbol('REPORTS_STORE');

export class MongoReportsAdapter implements ReportsStorePort {
  constructor(private readonly mongoose: Mongoose) {}

  async getBookingsSummary(query: BookingsSummaryQuery): Promise<BookingsSummaryResult> {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }

    const { startUtc } = dhakaDateToUtcRange(query.fromDateDhaka);
    const { endUtc } = dhakaDateToUtcRange(query.toDateDhaka);

    const match: Record<string, unknown> = {
      createdAtUtc: { $gte: startUtc, $lte: endUtc },
    };
    if (query.operatorId) {
      match['operatorId'] = query.operatorId;
    }

    const rows = await db
      .collection('bookings')
      .aggregate<{ _id: string; count: number }>(
        [
          { $match: match },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ],
        { maxTimeMS: 5000 },
      )
      .toArray();

    let totalBookings = 0;
    let confirmedBookings = 0;
    let cancelledBookings = 0;
    for (const row of rows) {
      totalBookings += row.count;
      if (row._id === 'confirmed') confirmedBookings += row.count;
      if (row._id === 'cancelled') cancelledBookings += row.count;
    }

    return {
      totalBookings,
      confirmedBookings,
      cancelledBookings,
    };
  }
}
