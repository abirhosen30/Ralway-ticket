import { z } from 'zod';

const DHAKA_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Client-side search form validation aligned with docs/openapi.yaml (GET /api/v1/trips).
 */
export const journeySearchSchema = z
  .object({
    originStationId: z.string().trim().min(1, 'Select an origin station.'),
    destinationStationId: z.string().trim().min(1, 'Select a destination station.'),
    serviceDateDhaka: z
      .string()
      .trim()
      .regex(DHAKA_DATE_REGEX, 'Use YYYY-MM-DD format.'),
  })
  .refine((data) => data.originStationId !== data.destinationStationId, {
    message: 'Origin and destination stations must be different.',
    path: ['destinationStationId'],
  });

export type JourneySearchInput = z.infer<typeof journeySearchSchema>;
