import { ValidationError } from '../../../shared/errors';

/**
 * Computes multikey `legIndexes` for atomic non-overlapping segment locking
 * backed by MongoDB partial unique index `{ tripId: 1, seatId: 1, legIndexes: 1 }`
 * (ADR-0004, docs/04-database-design.md §4.2, TC-003).
 *
 * - Whole-trip booking (when Q-005 selects whole-trip): `legIndexes = [0]`
 * - Segment booking (when Q-005 selects segment-based): `fromStopSequence .. toStopSequence - 1`
 */
export function computeLegIndexes(
  fromStopSequence: number,
  toStopSequence: number,
  mode: 'whole_trip' | 'segment' = 'whole_trip',
): readonly number[] {
  if (
    !Number.isInteger(fromStopSequence) ||
    !Number.isInteger(toStopSequence) ||
    fromStopSequence < 0 ||
    toStopSequence <= fromStopSequence
  ) {
    throw new ValidationError(
      'INVALID_ROUTE_STOPS',
      'toStopSequence must be an integer greater than fromStopSequence (>= 0).',
    );
  }

  if (mode === 'whole_trip') {
    return Object.freeze([0]);
  }

  const legs: number[] = [];
  for (let leg = fromStopSequence; leg < toStopSequence; leg++) {
    legs.push(leg);
  }
  return Object.freeze(legs);
}

export function doLegIndexesOverlap(
  a: readonly number[],
  b: readonly number[],
): boolean {
  const setA = new Set(a);
  return b.some((leg) => setA.has(leg));
}

export const ACTIVE_ALLOCATION_STATUSES = Object.freeze(['held', 'active'] as const);
