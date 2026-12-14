import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { MalformedRequestError } from '../../../shared/errors';
import { isUuid } from '../../../shared/id';
import type { AuthenticatedRequest } from '../../identity/api/auth.guard';
import { assertAuthenticated } from '../../identity/domain/auth-context';
import { RateLimit, RateLimitGuard } from '../../platform/security/rate-limit.guard';
import { BookingsService } from '../application/bookings.service';

const createBookingSchema = z
  .object({
    tripId: z.string().uuid(),
    fromStopSequence: z.number().int().min(0),
    toStopSequence: z.number().int().min(1),
    seatIds: z.array(z.string().uuid()).min(1),
    passengers: z
      .array(
        z
          .object({
            seatId: z.string().uuid(),
            fullName: z.string().trim().min(1).max(120),
            identityFields: z.record(z.string(), z.unknown()).optional(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const cancelBookingSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

function requireIdempotencyKey(headerValue: string | undefined): string {
  if (!headerValue || headerValue.length < 16 || headerValue.length > 128) {
    throw new MalformedRequestError(
      'IDEMPOTENCY_KEY_REQUIRED',
      'Idempotency-Key header (16-128 chars) is required.',
    );
  }
  return headerValue;
}

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'booking-create', limit: 10, windowSeconds: 60 })
  async createBooking(
    @Req() req: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    const key = requireIdempotencyKey(idempotencyKey);
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError(
        'REQUEST_MALFORMED',
        'Invalid booking request payload.',
        parsed.error.issues.map((issue) => ({
          field: issue.path.join('.') || 'body',
          code: 'INVALID_FIELD',
          message: issue.message,
        })),
      );
    }

    const result = await this.bookingsService.createBooking(actor, key, parsed.data);
    return result.body;
  }

  @Get()
  async listBookings(
    @Req() req: AuthenticatedRequest,
    @Query('limit') rawLimit?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.bookingsService.listBookings(actor, limit);
  }

  @Get(':bookingId')
  async getBooking(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId') bookingId: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(bookingId)) {
      throw new MalformedRequestError(
        'INVALID_ID_FORMAT',
        'bookingId must be a valid UUID.',
      );
    }
    return this.bookingsService.getBooking(actor, bookingId);
  }

  @Post(':bookingId/cancel')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'booking-cancel', limit: 20, windowSeconds: 60 })
  async cancelBooking(
    @Req() req: AuthenticatedRequest,
    @Param('bookingId') bookingId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(bookingId)) {
      throw new MalformedRequestError(
        'INVALID_ID_FORMAT',
        'bookingId must be a valid UUID.',
      );
    }
    const key = requireIdempotencyKey(idempotencyKey);
    const parsed = cancelBookingSchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new MalformedRequestError(
        'REQUEST_MALFORMED',
        'Invalid cancellation payload.',
      );
    }
    return this.bookingsService.cancelBooking(
      actor,
      bookingId,
      key,
      parsed.data.reason ?? null,
    );
  }
}
