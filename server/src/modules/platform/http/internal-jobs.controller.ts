import { timingSafeEqual } from 'crypto';
import { Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { UnauthorizedError } from '../../../shared/errors';
import { Public } from '../../identity/api/roles.decorator';
import { APP_ENV, AppEnv } from '../config/env.schema';

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

@Controller('internal/jobs')
export class InternalJobsController {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  @Public()
  @Post('notifications/dispatch')
  @HttpCode(200)
  dispatchPendingNotifications(
    @Headers('authorization') authorization: string | undefined,
  ) {
    const expected = `Bearer ${this.env.CRON_SECRET}`;
    if (!authorization || !constantTimeEquals(authorization, expected)) {
      throw new UnauthorizedError(
        'AUTH_UNAUTHENTICATED',
        'Valid cronAuth bearer secret is required.',
      );
    }

    // TODO(Q-008): Claim pending notification_outbox records via findOneAndUpdate and dispatch.
    return {
      processedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      executedAtUtc: new Date().toISOString(),
    };
  }
}
