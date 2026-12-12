import { Schema } from 'mongoose';

const baseOptions = {
  strict: true,
  autoIndex: false,
  versionKey: false,
} as const;

export const seatAllocationSchema = new Schema(
  {
    _id: { type: String, required: true },
    operatorId: { type: String, required: true },
    tripId: { type: String, required: true },
    seatId: { type: String, required: true },
    bookingId: { type: String, required: true },
    fromStopSequence: { type: Number, required: true },
    toStopSequence: { type: Number, required: true },
    legIndexes: { type: [Number], required: true },
    status: {
      type: String,
      enum: ['held', 'active', 'released', 'expired'],
      required: true,
    },
    expiresAtUtc: { type: Date, default: null },
    allocatedAtUtc: { type: Date, required: true },
    releasedAtUtc: { type: Date, default: null },
  },
  baseOptions,
);

export const bookingSchema = new Schema(
  {
    _id: { type: String, required: true },
    reference: { type: String, required: true },
    operatorId: { type: String, required: true },
    userId: { type: String, required: true },
    tripId: { type: String, required: true },
    fromStopSequence: { type: Number, required: true },
    toStopSequence: { type: Number, required: true },
    status: {
      type: String,
      enum: ['held', 'confirmed', 'cancelled', 'expired'],
      required: true,
    },
    totalPoisha: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['BDT'], required: true },
    expiresAtUtc: { type: Date, default: null },
    confirmedAtUtc: { type: Date, default: null },
    cancelledAtUtc: { type: Date, default: null },
    cancellationReason: { type: String, default: null },
    snapshot: { type: Schema.Types.Mixed, required: true },
    idempotencyKeyId: { type: String, required: true },
    version: { type: Number, required: true, default: 1 },
    schemaVersion: { type: Number, required: true, default: 1 },
    createdAtUtc: { type: Date, required: true },
    updatedAtUtc: { type: Date, required: true },
  },
  baseOptions,
);

export const idempotencyKeySchema = new Schema(
  {
    _id: { type: String, required: true },
    actorId: { type: String, required: true },
    operation: {
      type: String,
      enum: ['create_booking', 'cancel_booking', 'confirm_booking'],
      required: true,
    },
    key: { type: String, required: true },
    requestHash: { type: String, required: true },
    status: { type: String, enum: ['in_progress', 'completed'], required: true },
    responseStatus: { type: Number, default: null },
    responseBody: { type: Schema.Types.Mixed, default: null },
    createdAtUtc: { type: Date, required: true },
    expiresAtUtc: { type: Date, default: null },
  },
  baseOptions,
);

export const auditEventSchema = new Schema(
  {
    _id: { type: String, required: true },
    operatorId: { type: String, default: null },
    actorId: { type: String, default: null },
    actorRole: { type: String, required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    correlationId: { type: String, required: true },
    redactedSummary: { type: Schema.Types.Mixed, required: true },
    occurredAtUtc: { type: Date, required: true },
  },
  baseOptions,
);
