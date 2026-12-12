import { createHash } from 'crypto';
import { ConflictError } from '../../../shared/errors';

export type IdempotentOperation =
  | 'create_booking'
  | 'cancel_booking'
  | 'confirm_booking';

/**
 * Deterministic SHA-256 request payload hash for idempotency verification (TC-004, TC-005).
 */
export function hashIdempotentPayload(payload: unknown): string {
  const canonical = stableStringify(payload);
  return createHash('sha256').update(canonical).digest('hex');
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function assertIdempotencyPayloadMatches(
  storedHash: string,
  incomingHash: string,
): void {
  if (storedHash !== incomingHash) {
    throw new ConflictError(
      'IDEMPOTENCY_PAYLOAD_MISMATCH',
      'This Idempotency-Key was already used with a different request payload.',
    );
  }
}
