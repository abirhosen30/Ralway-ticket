import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '../src/shared/errors';
import { RateLimitGuard } from '../src/modules/platform/security/rate-limit.guard';

function makeContext(headers: Record<string, string> = {}, ip = '127.0.0.1') {
  const resHeaders: Record<string, string> = {};
  const res = {
    setHeader: (k: string, v: string) => {
      resHeaders[k] = v;
    },
  };
  const req = { headers, ip, actor: { userId: 'user-1' } };
  return {
    ctx: {
      getHandler: () => function handler() {},
      getClass: () => class Test {},
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    } as unknown as ExecutionContext,
    resHeaders,
  };
}

describe('RateLimitGuard', () => {
  it('allows when no policy is attached', async () => {
    const guard = new RateLimitGuard(new Reflector(), {
      consume: async () => ({ allowed: false, remaining: 0, retryAfterSeconds: 1 }),
    });
    const { ctx } = makeContext();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });

  it('sets headers and allows when under limit', async () => {
    const reflector = { getAllAndOverride: () => ({ name: 'test', limit: 5, windowSeconds: 60 }) } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector, {
      consume: async () => ({ allowed: true, remaining: 4, retryAfterSeconds: 60 }),
    });
    const { ctx, resHeaders } = makeContext();
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(resHeaders['X-RateLimit-Limit']).toBe('5');
    expect(resHeaders['X-RateLimit-Remaining']).toBe('4');
  });

  it('throws 429 DomainError when limit exceeded', async () => {
    const reflector = { getAllAndOverride: () => ({ name: 'test', limit: 5, windowSeconds: 60 }) } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector, {
      consume: async () => ({ allowed: false, remaining: 0, retryAfterSeconds: 30 }),
    });
    const { ctx } = makeContext();
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });
    try {
      await guard.canActivate(ctx);
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
    }
  });
});
