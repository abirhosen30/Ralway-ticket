import { MalformedRequestError } from '../src/shared/errors';
import { parseEnv } from '../src/modules/platform/config/env.schema';
import { assertNoUnsafeKeys } from '../src/modules/platform/http/query-sanitizer.pipe';
import { redactSensitive } from '../src/modules/platform/logging/json-logger.service';
import { HealthService } from '../src/modules/platform/health/health.service';

const VALID_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  MONGODB_URI: 'mongodb://localhost:27017/railway_test?replicaSet=rs0',
  MONGODB_DB_NAME: 'railway_test',
  BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
  BETTER_AUTH_URL: 'http://localhost:4000',
  CLIENT_ORIGIN: 'http://localhost:3000, https://preview.example.com',
  CRON_SECRET: 'cron-secret-value-123',
  LOG_LEVEL: 'info',
};

describe('platform/config (env.schema)', () => {
  it('parses valid environment configuration and splits explicit origins', () => {
    const env = parseEnv(VALID_ENV);
    expect(env.PORT).toBe(4000);
    expect(env.allowedOrigins).toEqual([
      'http://localhost:3000',
      'https://preview.example.com',
    ]);
  });

  it('rejects wildcard CORS origin', () => {
    expect(() => parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: '*' })).toThrow(/wildcard/);
  });

  it('rejects missing secrets without default fallback', () => {
    expect(() => parseEnv({ ...VALID_ENV, BETTER_AUTH_SECRET: undefined })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
  });
});

describe('platform/http (QuerySanitizerPipe)', () => {
  it('allows clean nested payloads', () => {
    expect(() =>
      assertNoUnsafeKeys({ tripId: '123', passengers: [{ fullName: 'Rahim' }] }),
    ).not.toThrow();
  });

  it('rejects MongoDB $ operators and dotted keys (TC-012)', () => {
    expect(() => assertNoUnsafeKeys({ serviceDateDhaka: { $ne: '1' } })).toThrow(
      MalformedRequestError,
    );
    expect(() => assertNoUnsafeKeys({ 'role.admin': true })).toThrow(
      MalformedRequestError,
    );
  });
});

describe('platform/logging (redaction)', () => {
  it('redacts credentials, tokens, cookies, and passenger PII', () => {
    const redacted = redactSensitive({
      correlationId: 'abc',
      password: 'secret',
      authorization: 'Bearer xyz',
      nested: { email: 'a@b.com', fullName: 'Rahim' },
    }) as Record<string, unknown>;

    expect(redacted['correlationId']).toBe('abc');
    expect(redacted['password']).toBe('[REDACTED]');
    expect(redacted['authorization']).toBe('[REDACTED]');
    expect((redacted['nested'] as Record<string, unknown>)['email']).toBe('[REDACTED]');
    expect((redacted['nested'] as Record<string, unknown>)['fullName']).toBe('[REDACTED]');
  });
});

describe('platform/health', () => {
  it('reports liveness and readiness states accurately', async () => {
    const degraded = new HealthService();
    expect(degraded.getLiveness().status).toBe('ok');
    expect(await degraded.getReadiness()).toMatchObject({
      status: 'degraded',
      checks: { mongodb: 'down' },
    });

    const ready = new HealthService({ ping: async () => true });
    expect(await ready.getReadiness()).toMatchObject({
      status: 'ready',
      checks: { mongodb: 'up' },
    });
  });
});
