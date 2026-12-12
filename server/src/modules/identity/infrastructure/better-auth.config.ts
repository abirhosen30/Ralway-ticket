import argon2 from 'argon2';
import { betterAuth } from 'better-auth';
import { mongodbAdapter } from '@better-auth/mongo-adapter';
import { admin, jwt, twoFactor } from 'better-auth/plugins';
import type { Db, MongoClient } from 'mongodb';
import type { AppEnv } from '../../platform/config/env.schema';

/**
 * Configures Better Auth inside server/ with MongoDB adapter, OWASP-aligned
 * Argon2id password hashing, httpOnly session cookies, JWT plugin, and
 * admin/twoFactor plugins (ADR-0013).
 */
export function createBetterAuthInstance(
  db: Db,
  client: MongoClient,
  env: AppEnv,
) {
  const isProd = env.NODE_ENV === 'production';

  return betterAuth({
    appName: 'Railway Ticket Booking',
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: mongodbAdapter(db, { client }),
    trustedOrigins: [...env.allowedOrigins],
    emailAndPassword: {
      enabled: true,
      password: {
        hash: async (password: string) =>
          argon2.hash(password, {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1,
          }),
        verify: async ({ hash, password }: { hash: string; password: string }) =>
          argon2.verify(hash, password),
      },
    },
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 300,
        strategy: 'jwt',
      },
    },
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        secure: isProd,
        sameSite: isProd ? 'lax' : 'lax',
      },
    },
    plugins: [
      jwt(),
      admin({
        defaultRole: 'passenger',
      }),
      twoFactor(),
    ],
  });
}
