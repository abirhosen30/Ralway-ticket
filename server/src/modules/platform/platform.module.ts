import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_ENV, parseEnv } from './config/env.schema';
import { MongooseService } from './database/mongoose.service';
import { CorrelationIdMiddleware } from './http/correlation-id.middleware';
import { InternalJobsController } from './http/internal-jobs.controller';
import { HealthController } from './health/health.controller';
import { HealthService, READINESS_PROBE } from './health/health.service';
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
    MongooseService,
    {
      provide: READINESS_PROBE,
      useExisting: MongooseService,
    },
    HealthService,
  ],
  exports: [APP_ENV, JsonLoggerService, MongooseService, READINESS_PROBE, HealthService],
})
export class PlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
