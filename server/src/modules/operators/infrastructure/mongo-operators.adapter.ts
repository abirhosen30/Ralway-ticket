import type { Mongoose } from 'mongoose';
import { ConflictError, UnavailableError } from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';
import type {
  OperatorMembershipRecord,
  OperatorRecord,
  OperatorsStorePort,
} from '../application/operators.service';

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

interface OperatorDoc {
  _id: string;
  code: string;
  name: string;
  status: 'active' | 'archived';
  version: number;
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

interface MembershipDoc {
  _id: string;
  operatorId: string;
  userId: string;
  status: 'active' | 'revoked';
  createdAtUtc: Date | string;
  updatedAtUtc: Date | string;
}

function toOperatorRecord(doc: OperatorDoc): OperatorRecord {
  return {
    id: doc._id,
    code: doc.code,
    name: doc.name,
    status: doc.status,
    version: doc.version,
    createdAtUtc: new Date(doc.createdAtUtc).toISOString(),
    updatedAtUtc: new Date(doc.updatedAtUtc).toISOString(),
  };
}

function toMembershipRecord(doc: MembershipDoc): OperatorMembershipRecord {
  return {
    id: doc._id,
    operatorId: doc.operatorId,
    userId: doc.userId,
    status: doc.status,
    createdAtUtc: new Date(doc.createdAtUtc).toISOString(),
    updatedAtUtc: new Date(doc.updatedAtUtc).toISOString(),
  };
}

export class MongoOperatorsAdapter implements OperatorsStorePort {
  constructor(private readonly mongoose: Mongoose) {}

  private get db() {
    const db = this.mongoose.connection.db;
    if (!db) {
      throw new UnavailableError('SERVICE_UNAVAILABLE', 'Database connection is not ready.');
    }
    return db;
  }

  private async writeAudit(
    entityType: string,
    entityId: string,
    action: string,
    actorId: string,
    operatorId: string | null,
  ): Promise<void> {
    await this.db.collection('audit_events').insertOne({
      _id: generateUuidV7(),
      operatorId,
      actorId,
      entityType,
      entityId,
      action,
      occurredAtUtc: new Date(),
    } as never);
  }

  async listOperators(limit: number): Promise<readonly OperatorRecord[]> {
    const docs = await this.db
      .collection<OperatorDoc>('operators')
      .find({})
      .sort({ createdAtUtc: -1 })
      .limit(limit)
      .toArray();
    return docs.map(toOperatorRecord);
  }

  async findOperatorById(operatorId: string): Promise<OperatorRecord | null> {
    const doc = await this.db
      .collection<OperatorDoc>('operators')
      .findOne({ _id: operatorId });
    return doc ? toOperatorRecord(doc) : null;
  }

  async createOperator(record: OperatorRecord, actorId: string): Promise<OperatorRecord> {
    try {
      await this.db.collection('operators').insertOne({
        _id: record.id,
        code: record.code,
        name: record.name,
        status: record.status,
        version: record.version,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError('OPERATOR_CODE_EXISTS', 'Operator code already exists.');
      }
      throw error;
    }

    await this.writeAudit('operator', record.id, 'operator.created', actorId, record.id);
    return record;
  }

  async updateOperator(
    operatorId: string,
    expectedVersion: number,
    patch: { readonly name?: string },
    actorId: string,
  ): Promise<OperatorRecord | null> {
    const setFields: Record<string, unknown> = { updatedAtUtc: new Date() };
    if (patch.name !== undefined) {
      setFields['name'] = patch.name;
    }

    const updated = await this.db.collection<OperatorDoc>('operators').findOneAndUpdate(
      { _id: operatorId, version: expectedVersion },
      { $set: setFields, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );

    if (!updated) {
      return null;
    }
    await this.writeAudit('operator', operatorId, 'operator.updated', actorId, operatorId);
    return toOperatorRecord(updated);
  }

  async archiveOperator(
    operatorId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<OperatorRecord | null> {
    const archived = await this.db.collection<OperatorDoc>('operators').findOneAndUpdate(
      { _id: operatorId, version: expectedVersion },
      { $set: { status: 'archived', updatedAtUtc: new Date() }, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );

    if (!archived) {
      return null;
    }
    await this.writeAudit('operator', operatorId, 'operator.archived', actorId, operatorId);
    return toOperatorRecord(archived);
  }

  async listMemberships(
    operatorId: string,
    limit: number,
  ): Promise<readonly OperatorMembershipRecord[]> {
    const docs = await this.db
      .collection<MembershipDoc>('operator_memberships')
      .find({ operatorId })
      .sort({ createdAtUtc: -1 })
      .limit(limit)
      .toArray();
    return docs.map(toMembershipRecord);
  }

  async createMembership(
    record: OperatorMembershipRecord,
    actorId: string,
  ): Promise<OperatorMembershipRecord> {
    try {
      await this.db.collection('operator_memberships').insertOne({
        _id: record.id,
        operatorId: record.operatorId,
        userId: record.userId,
        status: record.status,
        createdAtUtc: new Date(record.createdAtUtc),
        updatedAtUtc: new Date(record.updatedAtUtc),
      } as never);
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictError(
          'MEMBERSHIP_EXISTS',
          'User already has a membership for this operator.',
        );
      }
      throw error;
    }

    await this.writeAudit(
      'operator_membership',
      record.id,
      'operator_membership.created',
      actorId,
      record.operatorId,
    );
    return record;
  }

  async revokeMembership(
    operatorId: string,
    membershipId: string,
    actorId: string,
  ): Promise<OperatorMembershipRecord | null> {
    const revoked = await this.db.collection<MembershipDoc>('operator_memberships').findOneAndUpdate(
      { _id: membershipId, operatorId },
      { $set: { status: 'revoked', updatedAtUtc: new Date() } },
      { returnDocument: 'after' },
    );

    if (!revoked) {
      return null;
    }
    await this.writeAudit(
      'operator_membership',
      membershipId,
      'operator_membership.revoked',
      actorId,
      operatorId,
    );
    return toMembershipRecord(revoked);
  }
}
