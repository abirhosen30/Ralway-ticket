import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import { MalformedRequestError } from '../../../shared/errors';
import { isUuid } from '../../../shared/id';
import type { AuthenticatedRequest } from '../../identity/api/auth.guard';
import { Roles } from '../../identity/api/roles.decorator';
import { assertAuthenticated } from '../../identity/domain/auth-context';
import { CatalogService } from '../application/catalog.service';

const createStationSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    code: z.string().trim().min(2).max(16),
    name: z.string().trim().min(2).max(120),
    city: z.string().trim().min(2).max(80),
  })
  .strict();

const archiveSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    version: z.number().int().min(1),
  })
  .strict();

const routeStopSchema = z
  .object({
    stationId: z.string().uuid(),
    sequence: z.number().int().min(0),
    arrivalOffsetMinutes: z.number().int().min(0).nullable().optional(),
    departureOffsetMinutes: z.number().int().min(0).nullable().optional(),
    boardingAllowed: z.boolean(),
    alightingAllowed: z.boolean(),
  })
  .strict();

const createRouteSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    code: z.string().trim().min(2).max(24),
    name: z.string().trim().min(2).max(120),
    stops: z.array(routeStopSchema).min(2),
  })
  .strict();

const createTrainSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    code: z.string().trim().min(2).max(24),
    name: z.string().trim().min(2).max(120),
    configuredSeatCount: z.number().int().min(1).max(2000),
  })
  .strict();

const createCoachSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    code: z.string().trim().min(1).max(16),
    sequence: z.number().int().min(1),
    seatClass: z.string().trim().min(1).max(40),
  })
  .strict();

const createSeatsSchema = z
  .object({
    operatorId: z.string().uuid().optional(),
    coachId: z.string().uuid(),
    seats: z
      .array(
        z
          .object({
            seatNumber: z.string().trim().min(1).max(16),
            berthType: z.string().trim().min(1).max(32),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

@Roles('operator', 'admin')
@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('stations')
  listStations(
    @Req() req: AuthenticatedRequest,
    @Query('operatorId') operatorId?: string,
    @Query('limit') rawLimit?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.catalogService.listStations(actor, operatorId, limit);
  }

  @Post('stations')
  createStation(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const actor = assertAuthenticated(req.actor);
    const parsed = createStationSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid station payload.');
    }
    return this.catalogService.createStation(actor, parsed.data);
  }

  @Post('stations/:stationId/archive')
  @HttpCode(200)
  archiveStation(
    @Req() req: AuthenticatedRequest,
    @Param('stationId') stationId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(stationId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'stationId must be a valid UUID.');
    }
    const parsed = archiveSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid archive payload.');
    }
    return this.catalogService.archiveStation(
      actor,
      stationId,
      parsed.data.version,
      parsed.data.operatorId,
    );
  }

  @Get('routes')
  listRoutes(
    @Req() req: AuthenticatedRequest,
    @Query('operatorId') operatorId?: string,
    @Query('limit') rawLimit?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.catalogService.listRoutes(actor, operatorId, limit);
  }

  @Post('routes')
  createRoute(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const actor = assertAuthenticated(req.actor);
    const parsed = createRouteSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid route payload.');
    }
    return this.catalogService.createRoute(actor, parsed.data);
  }

  @Post('routes/:routeId/archive')
  @HttpCode(200)
  archiveRoute(
    @Req() req: AuthenticatedRequest,
    @Param('routeId') routeId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(routeId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'routeId must be a valid UUID.');
    }
    const parsed = archiveSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid archive payload.');
    }
    return this.catalogService.archiveRoute(
      actor,
      routeId,
      parsed.data.version,
      parsed.data.operatorId,
    );
  }

  @Get('trains')
  listTrains(
    @Req() req: AuthenticatedRequest,
    @Query('operatorId') operatorId?: string,
    @Query('limit') rawLimit?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.catalogService.listTrains(actor, operatorId, limit);
  }

  @Post('trains')
  createTrain(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const actor = assertAuthenticated(req.actor);
    const parsed = createTrainSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid train payload.');
    }
    return this.catalogService.createTrain(actor, parsed.data);
  }

  @Get('trains/:trainId/coaches')
  listCoaches(
    @Req() req: AuthenticatedRequest,
    @Param('trainId') trainId: string,
    @Query('operatorId') operatorId?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(trainId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'trainId must be a valid UUID.');
    }
    return this.catalogService.listCoaches(actor, trainId, operatorId);
  }

  @Post('trains/:trainId/coaches')
  createCoach(
    @Req() req: AuthenticatedRequest,
    @Param('trainId') trainId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(trainId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'trainId must be a valid UUID.');
    }
    const parsed = createCoachSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid coach payload.');
    }
    return this.catalogService.createCoach(actor, trainId, parsed.data);
  }

  @Get('trains/:trainId/seats')
  listSeats(
    @Req() req: AuthenticatedRequest,
    @Param('trainId') trainId: string,
    @Query('operatorId') operatorId?: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(trainId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'trainId must be a valid UUID.');
    }
    return this.catalogService.listSeats(actor, trainId, operatorId);
  }

  @Post('trains/:trainId/seats')
  createSeats(
    @Req() req: AuthenticatedRequest,
    @Param('trainId') trainId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(trainId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'trainId must be a valid UUID.');
    }
    const parsed = createSeatsSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid seats payload.');
    }
    return this.catalogService.createSeats(actor, trainId, parsed.data);
  }
}
