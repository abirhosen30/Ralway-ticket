import express from 'express';
import request from 'supertest';
import { createAuthRateLimitMiddleware } from '../src/modules/platform/http/auth-rate-limit.middleware';

describe('auth rate limit middleware', () => {
  it('returns 429 with problem details when limited', async () => {
    const app = express();
    app.use('/api/auth', createAuthRateLimitMiddleware({
      consume: async () => ({ allowed: false, remaining: 0, retryAfterSeconds: 12 }),
    }));
    app.get('/api/auth/get-session', (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/api/auth/get-session').expect(429);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 429, code: 'RATE_LIMITED' });
    expect(res.headers['retry-after']).toBe('12');
  });

  it('passes through when allowed', async () => {
    const app = express();
    app.use('/api/auth', createAuthRateLimitMiddleware({
      consume: async () => ({ allowed: true, remaining: 9, retryAfterSeconds: 60 }),
    }));
    app.get('/api/auth/get-session', (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/api/auth/get-session').expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['x-ratelimit-remaining']).toBe('9');
  });

  it('returns 503 problem details when limiter fails', async () => {
    const app = express();
    app.use('/api/auth', createAuthRateLimitMiddleware({
      consume: async () => { throw new Error('db down'); },
    }));
    app.get('/api/auth/get-session', (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/api/auth/get-session').expect(503);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
  });
});
