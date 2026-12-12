import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_ENV, parseEnv } from './config/env.schema';
import { CorrelationIdMiddleware } from './http/correlation-id.middleware';
import { InternalJobsController } from './http/internal-jobs.controller';
import { HealthController } from './health/health.controller';
import { HealthService } from './health/health.service';
import { JsonLoggerService } from './logging/json-logger.service';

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
    HealthService,
  ],
  exports: [APP_ENV, JsonLoggerService, HealthService],
})
export class PlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
