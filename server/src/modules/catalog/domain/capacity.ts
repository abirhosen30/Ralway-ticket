import { ValidationError } from '../../../shared/errors';

/**
 * Capacity-as-data validation (ADR-0010, NFR-012).
 * Never hardcode `100` in business logic — always validate against `configuredSeatCount`.
 */
export function assertCoachSeatCapacity(
  configuredSeatCount: number,
  existingCoachSeatsTotal: number,
  addingSeatCount: number,
): void {
  if (!Number.isInteger(configuredSeatCount) || configuredSeatCount < 1) {
    throw new ValidationError(
      'INVALID_CAPACITY',
      'Train configuredSeatCount must be a positive integer.',
    );
  }
  if (!Number.isInteger(addingSeatCount) || addingSeatCount < 1) {
    throw new ValidationError(
      'INVALID_CAPACITY',
      'Coach seatCount must be a positive integer.',
    );
  }
  if (existingCoachSeatsTotal + addingSeatCount > configuredSeatCount) {
    throw new ValidationError(
      'CAPACITY_LIMIT_EXCEEDED',
      `Adding ${addingSeatCount} seats exceeds configured train capacity (${configuredSeatCount}).`,
    );
  }
}
