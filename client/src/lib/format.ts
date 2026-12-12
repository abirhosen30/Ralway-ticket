/**
 * Formats integer BDT poisha for display without floating-point arithmetic (ADR-0011).
 */
export function formatBdtFromPoisha(
  amountPoisha: number,
  locale: 'en-BD' | 'bn-BD' = 'en-BD',
): string {
  if (!Number.isSafeInteger(amountPoisha) || amountPoisha < 0) {
    throw new RangeError(
      `amountPoisha must be a non-negative safe integer, received ${String(amountPoisha)}`,
    );
  }
  const taka = Math.trunc(amountPoisha / 100);
  const poisha = amountPoisha % 100;
  const formattedTaka = new Intl.NumberFormat(locale).format(taka);
  const paddedPoisha = String(poisha).padStart(2, '0');
  return `BDT ${formattedTaka}.${paddedPoisha}`;
}

/**
 * Formats a UTC ISO timestamp in explicit Asia/Dhaka (UTC+6) timezone (ADR-0011).
 */
export function formatDhakaDateTime(
  isoUtc: string,
  locale: 'en-BD' | 'bn-BD' = 'en-BD',
): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid UTC ISO timestamp: ${isoUtc}`);
  }
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}
