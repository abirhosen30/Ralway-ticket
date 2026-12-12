import { Injectable } from '@nestjs/common';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'authorization',
  'cookie',
  'set-cookie',
  'token',
  'secret',
  'better_auth_secret',
  'mongodb_uri',
  'cron_secret',
  'email',
  'phone',
  'fullname',
  'identityfields',
]);

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactSensitive);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitive(entry);
      }
    }
    return out;
  }
  return value;
}

@Injectable()
export class JsonLoggerService {
  constructor(
    private readonly minLevel: LogLevel = 'info',
    private readonly environment: string = 'development',
  ) {}

  log(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[this.minLevel]) {
      return;
    }
    const payload = {
      timestampUtc: new Date().toISOString(),
      level,
      service: 'railway-server',
      environment: this.environment,
      message,
      ...(context ? (redactSensitive(context) as Record<string, unknown>) : {}),
    };
    process.stdout.write(`${JSON.stringify(payload)}\n`);
  }

  info(message: string, context?: Record<string, unknown>): void {
    this.log('info', message, context);
  }

  warn(message: string, context?: Record<string, unknown>): void {
    this.log('warn', message, context);
  }

  error(message: string, context?: Record<string, unknown>): void {
    this.log('error', message, context);
  }
}
