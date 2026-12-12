import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { generateUuidV7 } from '../src/shared/id';
import { ADMIN_GOVERNANCE_PORT } from '../src/modules/admin/admin.controller';
import { SESSION_VERIFIER } from '../src/modules/identity/api/auth.guard';
import { APP_ENV } from '../src/modules/platform/config/env.schema';
import { ProblemDetailsFilter } from '../src/modules/platform/http/problem-details.filter';
import { QuerySanitizerPipe } from '../src/modules/platform/http/query-sanitizer.pipe';
import { createSecurityHeadersMiddleware } from '../src/modules/platform/http/security-headers.middleware';
import { JsonLoggerService } from '../src/modules/platform/logging/json-logger.service';

const OP_1 = generateUuidV7();
const OP_2 = generateUuidV7();
const ADMIN_ID = generateUuidV7();

describe('Security & RBAC Authorization Matrix (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(APP_ENV)
      .useValue({
        NODE_ENV: 'test',
        PORT: 4000,
        MONGODB_URI: 'mongodb://localhost:27017/test',
        MONGODB_DB_NAME: 'test',
        BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
        BETTER_AUTH_URL: 'http://localhost:4000',
        CLIENT_ORIGIN: 'http://localhost:3000',
        CRON_SECRET: 'cron-secret-value-123',
        LOG_LEVEL: 'error',
        allowedOrigins: ['http://localhost:3000'],
      })
      .overrideProvider(SESSION_VERIFIER)
      .useValue({
        verifyRequest: async (headers: Record<string, string | string[] | undefined>) => {
          const role = headers['x-test-role'];
          if (role === 'passenger') {
            return { userId: generateUuidV7(), role: 'passenger', operatorId: null };
          }
          if (role === 'operator') {
            return { userId: generateUuidV7(), role: 'operator', operatorId: OP_1 };
          }
          if (role === 'admin') {
            return { userId: ADMIN_ID, role: 'admin', operatorId: null };
          }
          return null;
        },
      })
      .overrideProvider(ADMIN_GOVERNANCE_PORT)
      .useValue({
        countActiveAdmins: async () => 1,
        findUserById: async (userId: string) =>
          userId === ADMIN_ID
            ? {
                id: ADMIN_ID,
                email: 'admin@rail.bd',
                name: 'Root Admin',
                role: 'admin',
                status: 'active',
              }
            : null,
        updateUserRoleAndRevokeSessions: async () => ({
          id: ADMIN_ID,
          email: 'admin@rail.bd',
          name: 'Root Admin',
          role: 'admin',
          status: 'active',
        }),
        listAuditEvents: async () => [],
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.enableCors({
      origin: ['http://localhost:3000'],
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Correlation-Id'],
    });
    app.use(createSecurityHeadersMiddleware(true));
    app.useGlobalPipes(new QuerySanitizerPipe());
    app.useGlobalFilters(new ProblemDetailsFilter(app.get(JsonLoggerService)));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('denies non-admin roles on /admin/* and protects last admin (TC-011)', async () => {
    const unauth = await request(app.getHttpServer()).get('/api/v1/admin/audit-events');
    expect(unauth.status).toBe(401);

    const passenger = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-events')
      .set('x-test-role', 'passenger');
    expect(passenger.status).toBe(403);

    const operator = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-events')
      .set('x-test-role', 'operator');
    expect(operator.status).toBe(403);

    const admin = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-events')
      .set('x-test-role', 'admin');
    expect(admin.status).toBe(200);

    const lastAdminDemote = await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${ADMIN_ID}/role`)
      .set('x-test-role', 'admin')
      .send({ role: 'passenger' });
    expect(lastAdminDemote.status).toBe(422);
    expect(lastAdminDemote.body.code).toBe('LAST_ADMIN_PROTECTED');
  });

  it('enforces operator scope and bounded date ranges on /reports/bookings-summary', async () => {
    const passenger = await request(app.getHttpServer()).get(
      '/api/v1/reports/bookings-summary?fromDateDhaka=2026-12-01&toDateDhaka=2026-12-10',
    );
    expect(passenger.status).toBe(401);

    const crossOp = await request(app.getHttpServer())
      .get(
        `/api/v1/reports/bookings-summary?fromDateDhaka=2026-12-01&toDateDhaka=2026-12-10&operatorId=${OP_2}`,
      )
      .set('x-test-role', 'operator');
    expect(crossOp.status).toBe(403);

    const unboundedRange = await request(app.getHttpServer())
      .get('/api/v1/reports/bookings-summary?fromDateDhaka=2026-01-01&toDateDhaka=2026-12-31')
      .set('x-test-role', 'operator');
    expect(unboundedRange.status).toBe(422);

    const validOp = await request(app.getHttpServer())
      .get('/api/v1/reports/bookings-summary?fromDateDhaka=2026-12-01&toDateDhaka=2026-12-10')
      .set('x-test-role', 'operator');
    expect(validOp.status).toBe(200);
  });

  it('protects /internal/jobs/notifications/dispatch with cronAuth (TC-018)', async () => {
    const missing = await request(app.getHttpServer()).post(
      '/api/v1/internal/jobs/notifications/dispatch',
    );
    expect(missing.status).toBe(401);

    const wrong = await request(app.getHttpServer())
      .post('/api/v1/internal/jobs/notifications/dispatch')
      .set('Authorization', 'Bearer wrong-secret');
    expect(wrong.status).toBe(401);

    const valid = await request(app.getHttpServer())
      .post('/api/v1/internal/jobs/notifications/dispatch')
      .set('Authorization', 'Bearer cron-secret-value-123');
    expect(valid.status).toBe(200);
    expect(valid.body.processedCount).toBe(0);
  });

  it('sets OWASP security headers and enforces strict CORS allowlist', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:3000');

    expect(allowed.status).toBe(200);
    expect(allowed.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(allowed.headers['x-frame-options']).toBe('DENY');
    expect(allowed.headers['permissions-policy']).toBe(
      'camera=(), microphone=(), geolocation=()',
    );
    expect(allowed.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const disallowed = await request(app.getHttpServer())
      .get('/api/v1/health/live')
      .set('Origin', 'https://evil.example');
    expect(disallowed.status).toBe(200);
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rejects NoSQL injection operators ($ and .) and enforces deny-by-default (TC-014)', async () => {
    const unauthMe = await request(app.getHttpServer()).get('/api/v1/users/me');
    expect(unauthMe.status).toBe(401);

    const dollarKey = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-role', 'passenger')
      .set('Idempotency-Key', 'nosql-test-key')
      .send({ $where: '1 == 1' });
    expect(dollarKey.status).toBe(400);

    const dottedKey = await request(app.getHttpServer())
      .post('/api/v1/bookings')
      .set('x-test-role', 'passenger')
      .set('Idempotency-Key', 'nosql-test-key-2')
      .send({ 'user.role': 'admin' });
    expect(dottedKey.status).toBe(400);
  });
});
