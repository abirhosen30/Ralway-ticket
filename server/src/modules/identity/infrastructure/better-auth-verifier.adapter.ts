import type { Db } from 'mongodb';
import type { SessionVerifierPort } from '../api/auth.guard';
import type { AuthenticatedActor, UserRole } from '../domain/auth-context';

export interface BetterAuthSessionReader {
  api: {
    getSession(input: { headers: Headers }): Promise<{
      user?: { id: string; role?: string | null } | null;
    } | null>;
  };
}

/**
 * Verifies incoming Better Auth session cookies / headers and resolves active
 * operator membership from MongoDB `operator_memberships` (ADR-0013, ADR-0006).
 */
export class BetterAuthSessionVerifier implements SessionVerifierPort {
  constructor(
    private readonly auth: BetterAuthSessionReader,
    private readonly db: Db,
  ) {}

  async verifyRequest(
    rawHeaders: Record<string, string | string[] | undefined>,
  ): Promise<AuthenticatedActor | null> {
    const headers = new Headers();
    for (const [key, value] of Object.entries(rawHeaders)) {
      if (typeof value === 'string') {
        headers.set(key, value);
      } else if (Array.isArray(value)) {
        headers.set(key, value.join(', '));
      }
    }

    const sessionResult = await this.auth.api.getSession({ headers });
    const user = sessionResult?.user;
    if (!user?.id) {
      return null;
    }

    const role: UserRole =
      user.role === 'admin' || user.role === 'operator' ? user.role : 'passenger';

    let operatorId: string | null = null;
    if (role === 'operator') {
      const membership = await this.db
        .collection<{ operatorId: string }>('operator_memberships')
        .findOne({ userId: user.id, status: 'active' });
      operatorId = membership?.operatorId ?? null;
    }

    return {
      userId: user.id,
      role,
      operatorId,
    };
  }
}
