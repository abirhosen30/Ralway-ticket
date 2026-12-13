import type { Mongoose } from 'mongoose';
import { UnavailableError } from '../../shared/errors';
import { generateUuidV7 } from '../../shared/id';
import type { UserRole } from '../identity/domain/auth-context';
import type { AdminGovernancePort } from './admin.controller';

interface BetterAuthUserDoc {
  _id: string;
  id?: string;
  email: string;
  name?: string;
  role?: string | null;
  banned?: boolean | null;
}

export class MongoAdminGovernanceAdapter implements AdminGovernancePort {
  constructor(private readonly mongoose: Mongoose) {}

  private get db() {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    return db;
  }

  async countActiveAdmins(): Promise<number> {
    return this.db
      .collection<BetterAuthUserDoc>('user')
      .countDocuments({ role: 'admin', banned: { $ne: true } });
  }

  async findUserById(userId: string) {
    const doc = await this.db
      .collection<BetterAuthUserDoc>('user')
      .findOne({ $or: [{ _id: userId }, { id: userId }] });
    if (!doc) return null;
    const role: UserRole =
      doc.role === 'admin' || doc.role === 'operator' ? doc.role : 'passenger';
    return {
      id: doc.id ?? String(doc._id),
      email: doc.email,
      name: doc.name ?? '',
      role,
      status: doc.banned ? 'disabled' : 'active',
    };
  }

  async updateUserRoleAndRevokeSessions(
    userId: string,
    newRole: UserRole,
    actorId: string,
  ) {
    await this.db.collection<BetterAuthUserDoc>('user').updateOne(
      { $or: [{ _id: userId }, { id: userId }] },
      { $set: { role: newRole, updatedAt: new Date() } },
    );

    // Revoke all active Better Auth sessions immediately on role change (TC-009).
    await this.db.collection('session').deleteMany({ userId });

    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId: null,
      actorId,
      entityType: 'user',
      entityId: userId,
      action: `user.role_updated:${newRole}`,
      occurredAtUtc: new Date(),
    } as never);

    const updated = await this.findUserById(userId);
    if (!updated) {
      throw new UnavailableError('RESOURCE_NOT_FOUND', 'User disappeared during update.');
    }
    return updated;
  }

  async listAuditEvents(limit: number): Promise<readonly unknown[]> {
    const docs = await this.db
      .collection<{
        _id: string;
        operatorId: string | null;
        actorId: string;
        entityType: string;
        entityId: string;
        action: string;
        occurredAtUtc: Date | string;
      }>('audit_events')
      .find({})
      .sort({ occurredAtUtc: -1 })
      .limit(limit)
      .maxTimeMS(5000)
      .toArray();

    return docs.map((d) => ({
      id: d._id,
      operatorId: d.operatorId,
      actorId: d.actorId,
      entityType: d.entityType,
      entityId: d.entityId,
      action: d.action,
      createdAtUtc: new Date(d.occurredAtUtc).toISOString(),
    }));
  }
}
