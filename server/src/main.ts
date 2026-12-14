import 'reflect-metadata';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { BetterAuthService } from './modules/identity/infrastructure/better-auth.service';
import { APP_ENV, AppEnv } from './modules/platform/config/env.schema';
import { ProblemDetailsFilter } from './modules/platform/http/problem-details.filter';
import { QuerySanitizerPipe } from './modules/platform/http/query-sanitizer.pipe';
import { createSecurityHeadersMiddleware } from './modules/platform/http/security-headers.middleware';
import { JsonLoggerService } from './modules/platform/logging/json-logger.service';
import { createAuthRateLimitMiddleware } from './modules/platform/http/auth-rate-limit.middleware';
import { RATE_LIMITER, RateLimiterPort } from './modules/platform/security/rate-limiter.port';

export async function bootstrap(): Promise<void> {
  // bodyParser: false prepares the Express adapter for Better Auth raw-body handling (ADR-0013).
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  const env = app.get<AppEnv>(APP_ENV);
  const logger = app.get(JsonLoggerService);
  const betterAuthService = app.get(BetterAuthService);

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: [...env.allowedOrigins],
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id'],
  });

  app.use(createSecurityHeadersMiddleware(env.NODE_ENV === 'production'));

  const expressApp = app.getHttpAdapter().getInstance() as express.Express;
  const rateLimiter = app.get<RateLimiterPort | null>(RATE_LIMITER, { strict: false }) ?? null;
  if (rateLimiter) {
    expressApp.use('/api/auth', createAuthRateLimitMiddleware(rateLimiter));
  }
  const authHandler = betterAuthService.getNodeHandler();
  if (authHandler) {
    expressApp.all('/api/auth/*', authHandler);
  }
  expressApp.use(express.json({ limit: '1mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.useGlobalPipes(new QuerySanitizerPipe());
  app.useGlobalFilters(new ProblemDetailsFilter(logger));
  app.enableShutdownHooks();

  await app.listen(env.PORT);
  logger.info('Server listening', { port: env.PORT, prefix: '/api/v1' });
}

if (require.main === module) {
  void bootstrap();
}
