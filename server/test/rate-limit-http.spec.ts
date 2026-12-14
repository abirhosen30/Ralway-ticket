import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DomainError } from '../src/shared/errors';
import { ProblemDetailsFilter } from '../src/modules/platform/http/problem-details.filter';
import { JsonLoggerService } from '../src/modules/platform/logging/json-logger.service';
import { RateLimit, RateLimitGuard } from '../src/modules/platform/security/rate-limit.guard';
import { RATE_LIMITER, RateLimiterPort } from '../src/modules/platform/security/rate-limiter.port';

@Controller('limited')
class LimitedController {
  @Get()
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'test-http-limit', limit: 2, windowSeconds: 60 })
  ok() {
    return { ok: true };
  }
}

describe('Rate limiting (HTTP)', () => {
  let app: INestApplication;
  let consume: jest.Mock;

  beforeEach(async () => {
    consume = jest.fn();
    const limiter: RateLimiterPort = { consume } as unknown as RateLimiterPort;

    const moduleRef = await Test.createTestingModule({
      controllers: [LimitedController],
      providers: [
        Reflector,
        RateLimitGuard,
        { provide: RATE_LIMITER, useValue: limiter },
        { provide: JsonLoggerService, useValue: new JsonLoggerService('error', 'test') },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new ProblemDetailsFilter(app.get(JsonLoggerService)));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with rate headers when allowed', async () => {
    consume.mockResolvedValue({ allowed: true, remaining: 1, retryAfterSeconds: 60 });
    const res = await request(app.getHttpServer()).get('/limited').expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['x-ratelimit-limit']).toBe('2');
    expect(res.headers['x-ratelimit-remaining']).toBe('1');
  });

  it('returns RFC7807 429 when limit exceeded', async () => {
    consume.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 30 });
    const res = await request(app.getHttpServer()).get('/limited').expect(429);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
      title: 'Too many requests',
    });
    expect(res.headers['retry-after']).toBe('30');
  });
});
