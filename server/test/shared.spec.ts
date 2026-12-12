import {
  addMoney,
  assertIntegerPoisha,
  createMoney,
  sumMoney,
} from '../src/shared/money';
import {
  dhakaDateToUtcRange,
  isValidDhakaDate,
  toDhakaDateString,
} from '../src/shared/time';
import { generateUuidV7, isUuid } from '../src/shared/id';

describe('shared/money', () => {
  it('creates immutable integer BDT poisha values', () => {
    const fare = createMoney(55000);
    expect(fare).toEqual({ amountPoisha: 55000, currency: 'BDT' });
    expect(Object.isFrozen(fare)).toBe(true);
  });

  it('rejects negative and floating-point values (INV-010)', () => {
    expect(() => assertIntegerPoisha(-1)).toThrow(RangeError);
    expect(() => assertIntegerPoisha(12.5)).toThrow(RangeError);
    expect(() => createMoney(Number.NaN)).toThrow(RangeError);
  });

  it('adds and sums money accurately', () => {
    const total = addMoney(createMoney(55000), createMoney(25050));
    expect(total).toEqual({ amountPoisha: 80050, currency: 'BDT' });
    expect(sumMoney([createMoney(100), createMoney(200), createMoney(300)])).toEqual({
      amountPoisha: 600,
      currency: 'BDT',
    });
  });
});

describe('shared/time (Asia/Dhaka <-> UTC)', () => {
  it('validates real YYYY-MM-DD dates', () => {
    expect(isValidDhakaDate('2026-12-20')).toBe(true);
    expect(isValidDhakaDate('2026-02-30')).toBe(false);
    expect(isValidDhakaDate('20-12-2026')).toBe(false);
  });

  it('handles Asia/Dhaka midnight boundary (TC-016)', () => {
    const range = dhakaDateToUtcRange('2026-12-20');
    expect(range.startUtc.toISOString()).toBe('2026-12-19T18:00:00.000Z');
    expect(range.endUtc.toISOString()).toBe('2026-12-20T18:00:00.000Z');

    // 00:15 Asia/Dhaka on 2026-12-20 is 18:15 UTC on 2026-12-19
    expect(toDhakaDateString(new Date('2026-12-19T18:15:00.000Z'))).toBe('2026-12-20');
    // 23:59 Asia/Dhaka on 2026-12-19 is 17:59 UTC on 2026-12-19
    expect(toDhakaDateString(new Date('2026-12-19T17:59:00.000Z'))).toBe('2026-12-19');
  });
});

describe('shared/id (UUIDv7)', () => {
  it('generates valid version-7 UUID strings', () => {
    const id1 = generateUuidV7(1_700_000_000_000);
    const id2 = generateUuidV7(1_700_000_000_005);
    expect(isUuid(id1)).toBe(true);
    expect(id1[14]).toBe('7');
    expect(id1 < id2).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
  });
});
