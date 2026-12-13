import { timingSafeEqual } from 'crypto';
import { Controller, Headers, HttpCode, Inject, Optional, Post } from '@nestjs/common';
import { UnauthorizedError } from '../../../shared/errors';
import { Public } from '../../identity/api/roles.decorator';
import { APP_ENV, AppEnv } from '../config/env.schema';
import {
  OUTBOX_DISPATCHER,
  type OutboxDispatcherPort,
} from './mongo-outbox-dispatcher.adapter';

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
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Optional()
    @Inject(OUTBOX_DISPATCHER)
    private readonly outboxDispatcher?: OutboxDispatcherPort,
  ) {}

  @Public()
  @Post('notifications/dispatch')
  @HttpCode(200)
  async dispatchPendingNotifications(
    @Headers('authorization') authorization: string | undefined,
  ) {
    const expected = `Bearer ${this.env.CRON_SECRET}`;
    if (!authorization || !constantTimeEquals(authorization, expected)) {
      throw new UnauthorizedError(
        'AUTH_UNAUTHENTICATED',
        'Valid cronAuth bearer secret is required.',
      );
    }

    if (this.outboxDispatcher) {
      return this.outboxDispatcher.dispatchPending(20);
    }

    return {
      processedCount: 0,
      succeededCount: 0,
      failedCount: 0,
      executedAtUtc: new Date().toISOString(),
    };
  }
}
