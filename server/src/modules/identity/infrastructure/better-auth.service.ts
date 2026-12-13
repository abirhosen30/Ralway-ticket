import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import type { RequestHandler } from 'express';
import type { Db, MongoClient } from 'mongodb';
import { APP_ENV, AppEnv } from '../../platform/config/env.schema';
import { MongooseService } from '../../platform/database/mongoose.service';
import type { SessionVerifierPort } from '../api/auth.guard';
import type { AuthenticatedActor } from '../domain/auth-context';
import type { createBetterAuthInstance } from './better-auth.config';
import { BetterAuthSessionVerifier } from './better-auth-verifier.adapter';

const nativeDynamicImport = new Function(
  'specifier',
  'return import(specifier)',
) as <T>(specifier: string) => Promise<T>;

/**
 * Lifecycle-managed Better Auth runtime service (ADR-0013).
 * Initializes Better Auth against the shared MongoDB connection outside test mode
 * and exposes both the Express `/api/auth/*` handler and SessionVerifierPort.
 */
@Injectable()
export class BetterAuthService implements SessionVerifierPort, OnModuleInit {
  private authInstance: ReturnType<typeof createBetterAuthInstance> | null = null;
  private authHandler: RequestHandler | null = null;
  private verifier: BetterAuthSessionVerifier | null = null;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly mongooseService: MongooseService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.env.NODE_ENV === 'test') {
      return;
    }

    const mongoose = await this.mongooseService.connect();
    const db = mongoose.connection.db as unknown as Db | undefined;
    if (!db) {
      throw new Error('MongoDB database handle unavailable for Better Auth initialization.');
    }

    const client = mongoose.connection.getClient() as unknown as MongoClient;
    const [{ toNodeHandler }, { createBetterAuthInstance: createAuth }] = await Promise.all([
      nativeDynamicImport<typeof import('better-auth/node')>('better-auth/node'),
      Promise.resolve().then(
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        () => require('./better-auth.config') as typeof import('./better-auth.config'),
      ),
    ]);

    this.authInstance = createAuth(db, client, this.env);
    this.authHandler = toNodeHandler(this.authInstance) as unknown as RequestHandler;
    this.verifier = new BetterAuthSessionVerifier(this.authInstance, db);
  }

  getNodeHandler(): RequestHandler | null {
    return this.authHandler;
  }

  async verifyRequest(
    headers: Record<string, string | string[] | undefined>,
  ): Promise<AuthenticatedActor | null> {
    if (!this.verifier) {
      return null;
    }
    return this.verifier.verifyRequest(headers);
  }
}
