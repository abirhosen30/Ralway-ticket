import type { NextFunction, Request, Response } from 'express';
import type { RateLimiterPort } from '../security/rate-limiter.port';

export function createAuthRateLimitMiddleware(rateLimiter: RateLimiterPort) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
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
  };
}
