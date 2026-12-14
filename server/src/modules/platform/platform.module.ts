import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { APP_ENV, parseEnv } from './config/env.schema';
import { MongooseService } from './database/mongoose.service';
import { CorrelationIdMiddleware } from './http/correlation-id.middleware';
import { InternalJobsController } from './http/internal-jobs.controller';
import {
  MongoOutboxDispatcherAdapter,
  OUTBOX_DISPATCHER,
} from './http/mongo-outbox-dispatcher.adapter';
import { HealthController } from './health/health.controller';
import { HealthService, READINESS_PROBE } from './health/health.service';
import { JsonLoggerService } from './logging/json-logger.service';
import { RateLimitGuard } from './security/rate-limit.guard';
import { MongoRateLimiterAdapter } from './security/mongo-rate-limiter.adapter';
import { RATE_LIMITER } from './security/rate-limiter.port';

@Global()
@Module({
  controllers: [HealthController, InternalJobsController],
  providers: [
    {
      provide: APP_ENV,
      useFactory: () => parseEnv(),
    },
    {
      provide: JsonLoggerService,
      useFactory: (env: ReturnType<typeof parseEnv>) =>
        new JsonLoggerService(env.LOG_LEVEL, env.NODE_ENV),
      inject: [APP_ENV],
    },
    MongooseService,
    {
      provide: READINESS_PROBE,
      useExisting: MongooseService,
    },
    {
      provide: OUTBOX_DISPATCHER,
      useFactory: (env: ReturnType<typeof parseEnv>, mongooseService: MongooseService) =>
        env.NODE_ENV === 'test'
          ? null
          : new MongoOutboxDispatcherAdapter(mongooseService.getMongoose()),
      inject: [APP_ENV, MongooseService],
    },
    {
      provide: RATE_LIMITER,
      useFactory: (env: ReturnType<typeof parseEnv>, mongooseService: MongooseService) =>
        env.NODE_ENV === 'test'
          ? null
          : new MongoRateLimiterAdapter(mongooseService.getMongoose()),
      inject: [APP_ENV, MongooseService],
    },
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
    HealthService,
  ],
  exports: [
    APP_ENV,
    JsonLoggerService,
    MongooseService,
    READINESS_PROBE,
    OUTBOX_DISPATCHER,
    RATE_LIMITER,
    HealthService,
  ],
})
export class PlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
