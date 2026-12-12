import { Module } from '@nestjs/common';
import { ADMIN_GOVERNANCE_PORT, AdminController } from './admin.controller';

@Module({
  controllers: [AdminController],
  providers: [
    {
      provide: ADMIN_GOVERNANCE_PORT,
      useValue: null,
    },
  ],
  exports: [ADMIN_GOVERNANCE_PORT],
})
export class AdminModule {}
