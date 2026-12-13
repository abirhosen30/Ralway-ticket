import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Optional,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { ConflictError, MalformedRequestError } from '../../../shared/errors';
import { isUuid } from '../../../shared/id';
import type { AuthenticatedRequest } from '../../identity/api/auth.guard';
import { Roles } from '../../identity/api/roles.decorator';
import {
  assertAuthenticated,
  resolveScopedOperatorId,
} from '../../identity/domain/auth-context';
import type { MongoTripReadAdapter } from '../infrastructure/mongo-trip-read.adapter';

export const STAFF_TRIP_STORE = Symbol('STAFF_TRIP_STORE');

const createTripSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    routeId: z.string().uuid(),
    trainId: z.string().uuid(),
    serviceDateDhaka: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    departureAtUtc: z.string().datetime(),
  })
  .strict();

const scopedBodySchema = z
  .object({
    operatorId: z.string().uuid().optional(),
  })
  .strict();

@Roles('operator', 'admin')
@Controller()
export class StaffTripsController {
  constructor(
    @Optional()
    @Inject(STAFF_TRIP_STORE)
    private readonly staffStore?: MongoTripReadAdapter,
  ) {}

  private requireStore(): MongoTripReadAdapter {
    if (!this.staffStore) {
      throw new ConflictError('SERVICE_UNAVAILABLE', 'Scheduling store is not configured.');
    }
    return this.staffStore;
  }

  @Get('staff/trips')
  async listStaffTrips(
    @Req() req: AuthenticatedRequest,
    @Query('operatorId') operatorId?: string,
    @Query('limit') rawLimit?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    const scopedOperatorId = resolveScopedOperatorId(actor, operatorId);
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    const data = this.staffStore
      ? await this.staffStore.listStaffTrips(scopedOperatorId, limit)
      : [];
    return {
      data,
      meta: { limit, nextCursor: null, hasMore: data.length >= limit },
    };
  }

  @Post('trips')
  async createTrip(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const actor = assertAuthenticated(req.actor);
    const parsed = createTripSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid trip payload.');
    }
    const scopedOperatorId = resolveScopedOperatorId(actor, parsed.data.operatorId);
    return this.requireStore().createStaffTrip(scopedOperatorId, actor.userId, parsed.data);
  }

  @Post('trips/:tripId/publish')
  @HttpCode(200)
  async publishTrip(
    @Req() req: AuthenticatedRequest,
    @Param('tripId') tripId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(tripId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'tripId must be a valid UUID.');
    }
    const parsed = scopedBodySchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid publish payload.');
    }
    const scopedOperatorId = resolveScopedOperatorId(actor, parsed.data.operatorId);
    return this.requireStore().publishTrip(scopedOperatorId, tripId, actor.userId);
  }

  @Post('trips/:tripId/cancel')
  @HttpCode(200)
  async cancelTrip(
    @Req() req: AuthenticatedRequest,
    @Param('tripId') tripId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(tripId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'tripId must be a valid UUID.');
    }
    const parsed = scopedBodySchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid cancel payload.');
    }
    const scopedOperatorId = resolveScopedOperatorId(actor, parsed.data.operatorId);
    // TODO(Q-019): Apply disruption handling & passenger notification policy when finalized.
    return this.requireStore().transitionTripStatus(
      scopedOperatorId,
      tripId,
      'cancelled',
      actor.userId,
    );
  }

  @Post('trips/:tripId/archive')
  @HttpCode(200)
  async archiveTrip(
    @Req() req: AuthenticatedRequest,
    @Param('tripId') tripId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(tripId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'tripId must be a valid UUID.');
    }
    const parsed = scopedBodySchema.safeParse(body ?? {});
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid archive payload.');
    }
    const scopedOperatorId = resolveScopedOperatorId(actor, parsed.data.operatorId);
    return this.requireStore().transitionTripStatus(
      scopedOperatorId,
      tripId,
      'archived',
      actor.userId,
    );
  }
}
