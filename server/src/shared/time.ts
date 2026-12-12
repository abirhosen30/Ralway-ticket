/**
 * Explicit UTC and Asia/Dhaka (UTC+6, no DST) helpers (ADR-0011).
 */
export const DHAKA_TIMEZONE = 'Asia/Dhaka';
export const DHAKA_UTC_OFFSET_MS = 6 * 60 * 60 * 1000;

const DHAKA_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDhakaDate(value: string): boolean {
  if (!DHAKA_DATE_REGEX.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Converts a YYYY-MM-DD calendar date in Asia/Dhaka into its inclusive-start,
 * exclusive-end UTC instant window.
 */
export function dhakaDateToUtcRange(serviceDateDhaka: string): {
  readonly startUtc: Date;
  readonly endUtc: Date;
} {
  if (!isValidDhakaDate(serviceDateDhaka)) {
    throw new RangeError(`Invalid Asia/Dhaka date string: ${serviceDateDhaka}`);
  }
  const startMs = Date.parse(`${serviceDateDhaka}T00:00:00.000Z`) - DHAKA_UTC_OFFSET_MS;
  const endMs = startMs + 24 * 60 * 60 * 1000;
  return {
    startUtc: new Date(startMs),
    endUtc: new Date(endMs),
  };
}

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Dhaka for a UTC instant.
 */
export function toDhakaDateString(utcInstant: Date): string {
  const shifted = new Date(utcInstant.getTime() + DHAKA_UTC_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}
