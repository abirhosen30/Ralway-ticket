/**
 * Integer minor-unit money representation (BDT poisha, 1 BDT = 100 poisha).
 * Floating-point arithmetic is explicitly forbidden (ADR-0011, INV-010).
 */
export interface Money {
  readonly amountPoisha: number;
  readonly currency: 'BDT';
}

export function assertIntegerPoisha(amountPoisha: number): void {
  if (!Number.isSafeInteger(amountPoisha) || amountPoisha < 0) {
    throw new RangeError(
      `amountPoisha must be a non-negative safe integer, received ${String(amountPoisha)}`,
    );
  }
}

export function createMoney(amountPoisha: number): Money {
  assertIntegerPoisha(amountPoisha);
  return Object.freeze({ amountPoisha, currency: 'BDT' });
}

export function addMoney(left: Money, right: Money): Money {
  return createMoney(left.amountPoisha + right.amountPoisha);
}

export function sumMoney(items: readonly Money[]): Money {
  let total = 0;
  for (const item of items) {
    assertIntegerPoisha(item.amountPoisha);
    total += item.amountPoisha;
  }
  return createMoney(total);
}
