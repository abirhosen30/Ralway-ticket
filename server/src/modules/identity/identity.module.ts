import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard, SESSION_VERIFIER } from './api/auth.guard';
import { UsersController } from './api/users.controller';

@Module({
  controllers: [UsersController],
  providers: [
    {
      provide: SESSION_VERIFIER,
      useValue: null,
    },
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [SESSION_VERIFIER],
})
export class IdentityModule {}
