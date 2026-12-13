import { Controller, Get, Inject, Optional, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { MalformedRequestError, ValidationError } from '../../shared/errors';
import { isValidDhakaDate } from '../../shared/time';
import type { AuthenticatedRequest } from '../identity/api/auth.guard';
import { Roles } from '../identity/api/roles.decorator';
import {
  assertAuthenticated,
  resolveScopedOperatorId,
} from '../identity/domain/auth-context';
import { REPORTS_STORE, type ReportsStorePort } from './mongo-reports.adapter';

const MAX_REPORT_DAYS = 31;

const reportQuerySchema = z
  .object({
    fromDateDhaka: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    toDateDhaka: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    operatorId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

@Controller('reports')
export class ReportsController {
  constructor(
    @Optional()
    @Inject(REPORTS_STORE)
    private readonly reportsStore?: ReportsStorePort,
  ) {}

  @Roles('operator', 'admin')
  @Get('bookings-summary')
  async getBookingsSummary(
    @Req() req: AuthenticatedRequest,
    @Query() query: Record<string, unknown>,
  ) {
    const actor = assertAuthenticated(req.actor);
    const parsed = reportQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new MalformedRequestError(
        'REQUEST_MALFORMED',
        'Invalid report query parameters.',
      );
    }

    const { fromDateDhaka, toDateDhaka, operatorId, limit } = parsed.data;
    if (!isValidDhakaDate(fromDateDhaka) || !isValidDhakaDate(toDateDhaka)) {
      throw new ValidationError('VALIDATION_FAILED', 'Invalid Dhaka calendar dates.');
    }

    const diffDays =
      (Date.parse(`${toDateDhaka}T00:00:00.000Z`) -
        Date.parse(`${fromDateDhaka}T00:00:00.000Z`)) /
      (24 * 60 * 60 * 1000);
    if (diffDays < 0 || diffDays > MAX_REPORT_DAYS) {
      throw new ValidationError(
        'VALIDATION_FAILED',
        `Report date range must be between 0 and ${MAX_REPORT_DAYS} days.`,
      );
    }

    const scopedOperatorId =
      actor.role === 'operator' ? resolveScopedOperatorId(actor, operatorId) : operatorId;

    const summary = this.reportsStore
      ? await this.reportsStore.getBookingsSummary({
          fromDateDhaka,
          toDateDhaka,
          operatorId: scopedOperatorId,
        })
      : { totalBookings: 0, confirmedBookings: 0, cancelledBookings: 0 };

    return {
      fromDateDhaka,
      toDateDhaka,
      ...summary,
      // TODO(Q-010): Define occupancyRate denominator and additional KPIs.
      occupancyRate: null,
      meta: { limit, nextCursor: null, hasMore: false },
    };
  }
}
