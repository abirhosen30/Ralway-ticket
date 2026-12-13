import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard, SESSION_VERIFIER } from './api/auth.guard';
import { UsersController } from './api/users.controller';
import { BetterAuthService } from './infrastructure/better-auth.service';

@Module({
  controllers: [UsersController],
  providers: [
    BetterAuthService,
    {
      provide: SESSION_VERIFIER,
      useExisting: BetterAuthService,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [SESSION_VERIFIER, BetterAuthService],
})
export class IdentityModule {}
