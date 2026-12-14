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
    expressApp.use('/api/auth', async (req, res, next) => {
      const forwarded = req.headers['x-forwarded-for'];
      const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim();
      const ip = forwardedIp || req.ip || 'unknown';
      try {
        const result = await rateLimiter.consume(`auth:${ip}`, 60, 60);
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
        res.setHeader('X-RateLimit-Limit', '60');
        res.setHeader('X-RateLimit-Remaining', String(result.remaining));
        if (!result.allowed) {
          res.status(429).type('application/problem+json').json({
            type: 'https://api.railway.example/problems/rate-limited',
            title: 'Too many requests',
            status: 429,
            detail: 'Rate limit exceeded. Please retry later.',
            code: 'RATE_LIMITED',
          });
          return;
        }
        next();
      } catch {
        res.status(503).type('application/problem+json').json({
          type: 'https://api.railway.example/problems/service-unavailable',
          title: 'Service unavailable',
          status: 503,
          detail: 'Rate limiting service is temporarily unavailable.',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
    });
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
