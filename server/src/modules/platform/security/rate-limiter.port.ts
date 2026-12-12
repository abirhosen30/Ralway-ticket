/**
 * Serverless-compatible rate-limit port (AGENTS.md §10, ADR-0009).
 * Concrete adapter uses MongoDB atomic counters in v1 (swappable for Redis later).
 */
export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
}

export interface RateLimiterPort {
  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');
