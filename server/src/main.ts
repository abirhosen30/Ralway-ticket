import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { APP_ENV, AppEnv } from './modules/platform/config/env.schema';
import { ProblemDetailsFilter } from './modules/platform/http/problem-details.filter';
import { QuerySanitizerPipe } from './modules/platform/http/query-sanitizer.pipe';
import { JsonLoggerService } from './modules/platform/logging/json-logger.service';

export async function bootstrap(): Promise<void> {
  // bodyParser: false prepares the Express adapter for Better Auth raw-body handling (ADR-0013).
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const env = app.get<AppEnv>(APP_ENV);
  const logger = app.get(JsonLoggerService);

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: [...env.allowedOrigins],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id'],
  });

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (env.NODE_ENV === 'production') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains',
      );
    }
    next();
  });

  app.useGlobalPipes(new QuerySanitizerPipe());
  app.useGlobalFilters(new ProblemDetailsFilter(logger));
  app.enableShutdownHooks();

  await app.listen(env.PORT);
  logger.info('Server listening', { port: env.PORT, prefix: '/api/v1' });
}

if (require.main === module) {
  void bootstrap();
}
