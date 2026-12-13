import { ForbiddenError, UnauthorizedError, ValidationError } from '../src/shared/errors';
import { generateUuidV7 } from '../src/shared/id';
import type { AuthenticatedRequest } from '../src/modules/identity/api/auth.guard';
import type { AppEnv } from '../src/modules/platform/config/env.schema';
import { InternalJobsController } from '../src/modules/platform/http/internal-jobs.controller';
import { ReportsController } from '../src/modules/reports/reports.controller';

describe('Phase 4 Reports & Outbox Jobs', () => {
  it('enforces operator scoping and 31-day bounds on reports', async () => {
    const op1 = generateUuidV7();
    const op2 = generateUuidV7();
    const controller = new ReportsController({
      getBookingsSummary: async (q) => ({
        totalBookings: q.operatorId === op1 ? 5 : 0,
        confirmedBookings: 4,
        cancelledBookings: 1,
      }),
    });

    const req = {
      actor: { userId: generateUuidV7(), role: 'operator', operatorId: op1 },
    } as unknown as AuthenticatedRequest;

    const ok = await controller.getBookingsSummary(req, {
      fromDateDhaka: '2026-12-01',
      toDateDhaka: '2026-12-10',
    });
    expect(ok.totalBookings).toBe(5);

    await expect(
      controller.getBookingsSummary(req, {
        fromDateDhaka: '2026-12-01',
        toDateDhaka: '2026-12-10',
        operatorId: op2,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      controller.getBookingsSummary(req, {
        fromDateDhaka: '2026-11-01',
        toDateDhaka: '2026-12-15',
      }),
    ).rejects.toThrow(ValidationError);
  });

  it('requires valid cronAuth and delegates to outbox dispatcher', async () => {
    const env = {
      CRON_SECRET: 'cron-secret-value-123',
    } as AppEnv;
    const controller = new InternalJobsController(env, {
      dispatchPending: async () => ({
        processedCount: 3,
        succeededCount: 3,
        failedCount: 0,
        executedAtUtc: '2026-12-13T00:00:00.000Z',
      }),
    });

    await expect(controller.dispatchPendingNotifications('Bearer wrong')).rejects.toThrow(
      UnauthorizedError,
    );

    const res = await controller.dispatchPendingNotifications('Bearer cron-secret-value-123');
    expect(res.processedCount).toBe(3);
  });
});
