import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { MalformedRequestError } from '../../../shared/errors';
import { isUuid } from '../../../shared/id';
import { Public } from '../../identity/api/roles.decorator';
import { RateLimit, RateLimitGuard } from '../../platform/security/rate-limit.guard';
import { TripsService } from '../application/trips.service';

const searchTripsQuerySchema = z
  .object({
    originStationId: z.string().uuid(),
    destinationStationId: z.string().uuid(),
    serviceDateDhaka: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    sort: z.enum(['departureAtUtc:asc', 'departureAtUtc:desc']).default('departureAtUtc:asc'),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z.string().max(512).optional(),
  })
  .strict();

const seatMapQuerySchema = z
  .object({
    fromStopSequence: z.coerce.number().int().min(0).optional(),
    toStopSequence: z.coerce.number().int().min(1).optional(),
  })
  .strict();

@Controller('trips')
export class TripsController {
  constructor(private readonly tripsService: TripsService) {}

  @Public()
  @Get()
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'trip-search', limit: 60, windowSeconds: 60 })
  async searchTrips(@Query() query: Record<string, unknown>) {
    const parsed = searchTripsQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new MalformedRequestError(
        'REQUEST_MALFORMED',
        'Invalid trip search query parameters.',
        parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'query',
          code: 'INVALID_QUERY_PARAM',
          message: issue.message,
        })),
      );
    }

    return this.tripsService.searchTrips(parsed.data);
  }

  @Public()
  @Get(':tripId')
  async getTrip(@Param('tripId') tripId: string) {
    if (!isUuid(tripId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'tripId must be a valid UUID.');
    }
    return this.tripsService.getTripDetail(tripId);
  }

  @Public()
  @Get(':tripId/seats')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'trip-seat-map', limit: 120, windowSeconds: 60 })
  async getTripSeatMap(
    @Param('tripId') tripId: string,
    @Query() query: Record<string, unknown>,
  ) {
    if (!isUuid(tripId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'tripId must be a valid UUID.');
    }
    const parsed = seatMapQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new MalformedRequestError(
        'REQUEST_MALFORMED',
        'Invalid seat map query parameters.',
      );
    }
    return this.tripsService.getAdvisorySeatMap(
      tripId,
      parsed.data.fromStopSequence,
      parsed.data.toStopSequence,
    );
  }
}
