import { describe, expect, it } from 'vitest';
import { formatBdtFromPoisha, formatDhakaDateTime } from './format';
import { journeySearchSchema } from './validation';

describe('formatBdtFromPoisha', () => {
  it('formats integer poisha cleanly without floating-point math', () => {
    expect(formatBdtFromPoisha(55000)).toBe('BDT 550.00');
    expect(formatBdtFromPoisha(55005)).toBe('BDT 550.05');
    expect(formatBdtFromPoisha(0)).toBe('BDT 0.00');
  });

  it('rejects negative and non-integer values', () => {
    expect(() => formatBdtFromPoisha(-10)).toThrow(RangeError);
    expect(() => formatBdtFromPoisha(12.34)).toThrow(RangeError);
  });
});

describe('formatDhakaDateTime', () => {
  it('converts UTC instants to Asia/Dhaka (UTC+6) across midnight', () => {
    const formatted = formatDhakaDateTime('2026-12-19T18:15:00.000Z', 'en-BD');
    expect(formatted).toContain('20');
    expect(formatted).toContain('00:15');
  });
});

describe('journeySearchSchema', () => {
  it('accepts valid distinct stations and YYYY-MM-DD date', () => {
    const result = journeySearchSchema.safeParse({
      originStationId: 'DAC',
      destinationStationId: 'CGP',
      serviceDateDhaka: '2026-12-20',
    });
    expect(result.success).toBe(true);
  });

  it('rejects identical origin and destination stations', () => {
    const result = journeySearchSchema.safeParse({
      originStationId: 'DAC',
      destinationStationId: 'DAC',
      serviceDateDhaka: '2026-12-20',
    });
    expect(result.success).toBe(false);
  });
});
