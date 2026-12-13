import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  ConflictError,
  NotFoundError,
} from '../../../shared/errors';
import { generateUuidV7 } from '../../../shared/id';

export interface OperatorRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: 'active' | 'archived';
  readonly version: number;
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface OperatorMembershipRecord {
  readonly id: string;
  readonly operatorId: string;
  readonly userId: string;
  readonly status: 'active' | 'revoked';
  readonly createdAtUtc: string;
  readonly updatedAtUtc: string;
}

export interface OperatorsStorePort {
  listOperators(limit: number): Promise<readonly OperatorRecord[]>;
  findOperatorById(operatorId: string): Promise<OperatorRecord | null>;
  createOperator(record: OperatorRecord, actorId: string): Promise<OperatorRecord>;
  updateOperator(
    operatorId: string,
    expectedVersion: number,
    patch: { readonly name?: string },
    actorId: string,
  ): Promise<OperatorRecord | null>;
  archiveOperator(
    operatorId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<OperatorRecord | null>;
  listMemberships(operatorId: string, limit: number): Promise<readonly OperatorMembershipRecord[]>;
  createMembership(
    record: OperatorMembershipRecord,
    actorId: string,
  ): Promise<OperatorMembershipRecord>;
  revokeMembership(
    operatorId: string,
    membershipId: string,
    actorId: string,
  ): Promise<OperatorMembershipRecord | null>;
}

export const OPERATORS_STORE = Symbol('OPERATORS_STORE');

@Injectable()
export class OperatorsService {
  constructor(
    @Optional() @Inject(OPERATORS_STORE) private readonly store?: OperatorsStorePort,
  ) {}

  async listOperators(limit: number) {
    const data = this.store ? await this.store.listOperators(limit) : [];
    return {
      data,
      meta: { limit, nextCursor: null, hasMore: data.length >= limit },
    };
  }

  async getOperator(operatorId: string): Promise<OperatorRecord> {
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    const found = await this.store.findOperatorById(operatorId);
    if (!found) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    return found;
  }

  async createOperator(
    input: { readonly code: string; readonly name: string },
    actorId: string,
  ): Promise<OperatorRecord> {
    if (!this.store) {
      throw new ConflictError('SERVICE_UNAVAILABLE', 'Operators store is not configured.');
    }
    const now = new Date().toISOString();
    const record: OperatorRecord = {
      id: generateUuidV7(),
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      status: 'active',
      version: 1,
      createdAtUtc: now,
      updatedAtUtc: now,
    };
    return this.store.createOperator(record, actorId);
  }

  async updateOperator(
    operatorId: string,
    input: { readonly version: number; readonly name?: string },
    actorId: string,
  ): Promise<OperatorRecord> {
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    const existing = await this.store.findOperatorById(operatorId);
    if (!existing) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    const updated = await this.store.updateOperator(
      operatorId,
      input.version,
      { name: input.name?.trim() },
      actorId,
    );
    if (!updated) {
      throw new ConflictError('CONFLICT_VERSION', 'Operator was modified concurrently.');
    }
    return updated;
  }

  async archiveOperator(
    operatorId: string,
    expectedVersion: number,
    actorId: string,
  ): Promise<OperatorRecord> {
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    const existing = await this.store.findOperatorById(operatorId);
    if (!existing) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Operator not found.');
    }
    const archived = await this.store.archiveOperator(operatorId, expectedVersion, actorId);
    if (!archived) {
      throw new ConflictError('CONFLICT_VERSION', 'Operator was modified concurrently.');
    }
    return archived;
  }

  async listMemberships(operatorId: string, limit: number) {
    await this.getOperator(operatorId);
    const data = this.store ? await this.store.listMemberships(operatorId, limit) : [];
    return {
      data,
      meta: { limit, nextCursor: null, hasMore: data.length >= limit },
    };
  }

  async assignMembership(
    operatorId: string,
    userId: string,
    actorId: string,
  ): Promise<OperatorMembershipRecord> {
    await this.getOperator(operatorId);
    if (!this.store) {
      throw new ConflictError('SERVICE_UNAVAILABLE', 'Operators store is not configured.');
    }
    const now = new Date().toISOString();
    return this.store.createMembership(
      {
        id: generateUuidV7(),
        operatorId,
        userId,
        status: 'active',
        createdAtUtc: now,
        updatedAtUtc: now,
      },
      actorId,
    );
  }

  async revokeMembership(
    operatorId: string,
    membershipId: string,
    actorId: string,
  ): Promise<OperatorMembershipRecord> {
    await this.getOperator(operatorId);
    if (!this.store) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Membership not found.');
    }
    const revoked = await this.store.revokeMembership(operatorId, membershipId, actorId);
    if (!revoked) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Membership not found.');
    }
    return revoked;
  }
}
