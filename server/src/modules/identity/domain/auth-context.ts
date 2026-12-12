import { ForbiddenError, UnauthorizedError } from '../../../shared/errors';

export type UserRole = 'passenger' | 'operator' | 'admin';

export interface AuthenticatedActor {
  readonly userId: string;
  readonly role: UserRole;
  /**
   * Server-resolved active operator membership IDs from `operator_memberships`.
   * Client-supplied operatorId values are never trusted for staff actions (ADR-0006).
   */
  readonly operatorId: string | null;
}

export function assertAuthenticated(
  actor: AuthenticatedActor | undefined | null,
): AuthenticatedActor {
  if (!actor) {
    throw new UnauthorizedError('AUTH_UNAUTHENTICATED', 'Authentication required.');
  }
  return actor;
}

export function assertRoles(
  actor: AuthenticatedActor,
  allowedRoles: readonly UserRole[],
): void {
  if (!allowedRoles.includes(actor.role)) {
    throw new ForbiddenError('AUTH_FORBIDDEN', 'Insufficient role permissions.');
  }
}

/**
 * Resolves the effective operatorId for staff queries/mutations (INV-006, ADR-0006).
 * - `operator`: strictly uses server-derived `actor.operatorId`; rejects tampering.
 * - `admin`: may specify target `requestedOperatorId`.
 * - `passenger`: forbidden.
 */
export function resolveScopedOperatorId(
  actor: AuthenticatedActor,
  requestedOperatorId?: string,
): string {
  if (actor.role === 'operator') {
    if (!actor.operatorId) {
      throw new ForbiddenError(
        'TENANT_SCOPE_FORBIDDEN',
        'Operator account has no active operator membership.',
      );
    }
    if (requestedOperatorId && requestedOperatorId !== actor.operatorId) {
      throw new ForbiddenError(
        'TENANT_SCOPE_FORBIDDEN',
        'Cross-operator access is not permitted.',
      );
    }
    return actor.operatorId;
  }

  if (actor.role === 'admin') {
    if (!requestedOperatorId) {
      throw new ForbiddenError(
        'TENANT_SCOPE_FORBIDDEN',
        'Admin must specify an explicit operatorId for scoped mutations.',
      );
    }
    return requestedOperatorId;
  }

  throw new ForbiddenError('AUTH_FORBIDDEN', 'Insufficient role permissions.');
}

/**
 * Enforces object-level ownership (BOLA / IDOR prevention, OWASP API1).
 */
export function assertBookingAccess(
  actor: AuthenticatedActor,
  booking: { readonly userId: string; readonly operatorId: string },
): void {
  if (actor.role === 'admin') {
    return;
  }
  if (actor.role === 'operator' && actor.operatorId === booking.operatorId) {
    return;
  }
  if (actor.role === 'passenger' && actor.userId === booking.userId) {
    return;
  }
  throw new ForbiddenError('AUTH_FORBIDDEN', 'You do not have access to this booking.');
}
