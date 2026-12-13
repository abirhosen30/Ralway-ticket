import { existsSync } from 'fs';
import { resolve } from 'path';
import { z } from 'zod';

/**
 * Typed startup environment schema (AGENTS.md §7, docs/operations/environments-and-deployment.md).
 * No secret has a default fallback value.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().min(1, 'MONGODB_DB_NAME is required'),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.string().url('BETTER_AUTH_URL must be a valid URL'),
  CLIENT_ORIGIN: z
    .string()
    .min(1, 'CLIENT_ORIGIN must contain at least one explicit origin'),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof envSchema> & {
  readonly allowedOrigins: readonly string[];
};

export function parseEnv(raw?: NodeJS.ProcessEnv): AppEnv {
  if (!raw && process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
    const envPath = resolve(process.cwd(), '.env');
    if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(envPath);
    }
  }
  const source = raw ?? process.env;
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const allowedOrigins = parsed.data.CLIENT_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (allowedOrigins.includes('*')) {
    throw new Error(
      'Invalid environment configuration: CLIENT_ORIGIN must not contain wildcard "*"',
    );
  }

  return Object.freeze({
    ...parsed.data,
    allowedOrigins: Object.freeze(allowedOrigins),
  });
}

export const APP_ENV = Symbol('APP_ENV');
