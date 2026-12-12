import { Controller, Get, Req } from '@nestjs/common';
import type { AuthenticatedRequest } from './auth.guard';
import { assertAuthenticated } from '../domain/auth-context';

@Controller('users')
export class UsersController {
  @Get('me')
  getCurrentUser(@Req() req: AuthenticatedRequest) {
    const actor = assertAuthenticated(req.actor);
    return {
      id: actor.userId,
      role: actor.role,
      operatorId: actor.operatorId,
    };
  }
}
