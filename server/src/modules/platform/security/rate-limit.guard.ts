import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { DomainError } from '../../../shared/errors';
import { RATE_LIMITER, RateLimiterPort } from './rate-limiter.port';

export const RATE_LIMIT_KEY = 'rateLimit';

export interface RateLimitPolicy {
  readonly name: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

export const RateLimit = (policy: RateLimitPolicy) =>
  (target: object, propertyKey?: string | symbol, descriptor?: PropertyDescriptor) => {
    Reflect.defineMetadata(RATE_LIMIT_KEY, policy, descriptor?.value ?? target);
    return descriptor ?? target;
  };

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() @Inject(RATE_LIMITER) private readonly limiter?: RateLimiterPort,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<RateLimitPolicy | undefined>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!policy || !this.limiter) {
      return true;
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { actor?: { userId?: string } }>();
    const res = http.getResponse<Response>();

    const forwarded = req.headers['x-forwarded-for'];
    const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim();
    const ip = forwardedIp || req.ip || 'unknown';
    const actorId = req.actor?.userId ?? 'anon';
    const key = `${policy.name}:${actorId}:${ip}`;

    const result = await this.limiter.consume(key, policy.limit, policy.windowSeconds);
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    res.setHeader('X-RateLimit-Limit', String(policy.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      throw new DomainError(
        429,
        'RATE_LIMITED',
        'Too many requests',
        'Rate limit exceeded. Please retry later.',
      );
    }

    return true;
  }
}
