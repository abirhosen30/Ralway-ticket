import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { UnauthorizedError } from '../../../shared/errors';
import {
  assertRoles,
  AuthenticatedActor,
  UserRole,
} from '../domain/auth-context';
import { IS_PUBLIC_KEY, ROLES_KEY } from './roles.decorator';

export interface SessionVerifierPort {
  verifyRequest(headers: Record<string, string | string[] | undefined>): Promise<AuthenticatedActor | null>;
}

export const SESSION_VERIFIER = Symbol('SESSION_VERIFIER');

export interface AuthenticatedRequest extends Request {
  actor?: AuthenticatedActor;
}

/**
 * Deny-by-default NestJS guard integrating with Better Auth via SessionVerifierPort (ADR-0013).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(SESSION_VERIFIER) private readonly sessionVerifier?: SessionVerifierPort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!this.sessionVerifier) {
      throw new UnauthorizedError(
        'AUTH_UNAUTHENTICATED',
        'Authentication verifier is not configured.',
      );
    }

    const actor = await this.sessionVerifier.verifyRequest(request.headers);
    if (!actor) {
      throw new UnauthorizedError('AUTH_SESSION_INVALID', 'Valid session required.');
    }

    request.actor = actor;

    const requiredRoles = this.reflector.getAllAndOverride<readonly UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (requiredRoles && requiredRoles.length > 0) {
      assertRoles(actor, requiredRoles);
    }

    return true;
  }
}
