import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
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
import { OperatorsService } from '../application/operators.service';

const createOperatorSchema = z
  .object({
    code: z.string().trim().min(2).max(20),
    name: z.string().trim().min(2).max(120),
  })
  .strict();

const updateOperatorSchema = z
  .object({
    version: z.number().int().min(1),
    name: z.string().trim().min(2).max(120).optional(),
  })
  .strict();

const archiveOperatorSchema = z
  .object({
    version: z.number().int().min(1),
  })
  .strict();

const assignMembershipSchema = z
  .object({
    userId: z.string().uuid(),
  })
  .strict();

@Roles('admin')
@Controller('admin/operators')
export class AdminOperatorsController {
  constructor(private readonly operatorsService: OperatorsService) {}

  @Get()
  listOperators(@Query('limit') rawLimit?: string) {
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.operatorsService.listOperators(limit);
  }

  @Post()
  createOperator(@Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const actor = assertAuthenticated(req.actor);
    const parsed = createOperatorSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid operator payload.');
    }
    return this.operatorsService.createOperator(parsed.data, actor.userId);
  }

  @Get(':operatorId')
  getOperator(@Param('operatorId') operatorId: string) {
    if (!isUuid(operatorId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'operatorId must be a valid UUID.');
    }
    return this.operatorsService.getOperator(operatorId);
  }

  @Patch(':operatorId')
  updateOperator(
    @Req() req: AuthenticatedRequest,
    @Param('operatorId') operatorId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(operatorId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'operatorId must be a valid UUID.');
    }
    const parsed = updateOperatorSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid operator update payload.');
    }
    return this.operatorsService.updateOperator(operatorId, parsed.data, actor.userId);
  }

  @Post(':operatorId/archive')
  @HttpCode(200)
  archiveOperator(
    @Req() req: AuthenticatedRequest,
    @Param('operatorId') operatorId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(operatorId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'operatorId must be a valid UUID.');
    }
    const parsed = archiveOperatorSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid archive payload.');
    }
    return this.operatorsService.archiveOperator(operatorId, parsed.data.version, actor.userId);
  }

  @Get(':operatorId/memberships')
  listMemberships(
    @Param('operatorId') operatorId: string,
    @Query('limit') rawLimit?: string,
  ) {
    if (!isUuid(operatorId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'operatorId must be a valid UUID.');
    }
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    return this.operatorsService.listMemberships(operatorId, limit);
  }

  @Post(':operatorId/memberships')
  assignMembership(
    @Req() req: AuthenticatedRequest,
    @Param('operatorId') operatorId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(operatorId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'operatorId must be a valid UUID.');
    }
    const parsed = assignMembershipSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid membership payload.');
    }
    return this.operatorsService.assignMembership(operatorId, parsed.data.userId, actor.userId);
  }

  @Post(':operatorId/memberships/:membershipId/revoke')
  @HttpCode(200)
  revokeMembership(
    @Req() req: AuthenticatedRequest,
    @Param('operatorId') operatorId: string,
    @Param('membershipId') membershipId: string,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(operatorId) || !isUuid(membershipId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'Identifiers must be valid UUIDs.');
    }
    return this.operatorsService.revokeMembership(operatorId, membershipId, actor.userId);
  }
}
