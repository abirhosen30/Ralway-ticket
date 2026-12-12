import {
  Body,
  Controller,
  Get,
  Inject,
  Optional,
  Param,
  Patch,
  Query,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import {
  MalformedRequestError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors';
import { isUuid } from '../../shared/id';
import type { AuthenticatedRequest } from '../identity/api/auth.guard';
import { Roles } from '../identity/api/roles.decorator';
import { assertAuthenticated, UserRole } from '../identity/domain/auth-context';

export interface AdminGovernancePort {
  countActiveAdmins(): Promise<number>;
  findUserById(userId: string): Promise<{
    readonly id: string;
    readonly email: string;
    readonly name: string;
    readonly role: UserRole;
    readonly status: string;
  } | null>;
  updateUserRoleAndRevokeSessions(
    userId: string,
    newRole: UserRole,
    actorId: string,
  ): Promise<{
    readonly id: string;
    readonly email: string;
    readonly name: string;
    readonly role: UserRole;
    readonly status: string;
  }>;
  listAuditEvents(limit: number): Promise<readonly unknown[]>;
}

export const ADMIN_GOVERNANCE_PORT = Symbol('ADMIN_GOVERNANCE_PORT');

const updateRoleSchema = z
  .object({
    role: z.enum(['passenger', 'operator', 'admin']),
  })
  .strict();

@Controller('admin')
export class AdminController {
  constructor(
    @Optional()
    @Inject(ADMIN_GOVERNANCE_PORT)
    private readonly adminPort?: AdminGovernancePort,
  ) {}

  @Roles('admin')
  @Patch('users/:userId/role')
  async updateUserRole(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() body: unknown,
  ) {
    const actor = assertAuthenticated(req.actor);
    if (!isUuid(userId)) {
      throw new MalformedRequestError('INVALID_ID_FORMAT', 'userId must be a valid UUID.');
    }
    const parsed = updateRoleSchema.safeParse(body);
    if (!parsed.success) {
      throw new MalformedRequestError('REQUEST_MALFORMED', 'Invalid role payload.');
    }

    if (!this.adminPort) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'User not found.');
    }

    const target = await this.adminPort.findUserById(userId);
    if (!target) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'User not found.');
    }

    if (target.role === 'admin' && parsed.data.role !== 'admin') {
      const adminCount = await this.adminPort.countActiveAdmins();
      if (adminCount <= 1) {
        throw new ValidationError(
          'LAST_ADMIN_PROTECTED',
          'Cannot demote the last active platform administrator.',
        );
      }
    }

    return this.adminPort.updateUserRoleAndRevokeSessions(
      userId,
      parsed.data.role,
      actor.userId,
    );
  }

  @Roles('admin')
  @Get('audit-events')
  async listAuditEvents(@Query('limit') rawLimit?: string) {
    const limit = Math.min(100, Math.max(1, Number(rawLimit ?? 20) || 20));
    const data = this.adminPort ? await this.adminPort.listAuditEvents(limit) : [];
    return {
      data,
      meta: { limit, nextCursor: null, hasMore: data.length >= limit },
    };
  }
}
