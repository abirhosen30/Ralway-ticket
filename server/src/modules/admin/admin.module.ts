import { Module } from '@nestjs/common';
import { MongooseService } from '../platform/database/mongoose.service';
import { ADMIN_GOVERNANCE_PORT, AdminController } from './admin.controller';
import { MongoAdminGovernanceAdapter } from './mongo-admin-governance.adapter';

@Module({
  controllers: [AdminController],
  providers: [
    {
      provide: ADMIN_GOVERNANCE_PORT,
      useFactory: (mongooseService: MongooseService) =>
        new MongoAdminGovernanceAdapter(mongooseService.getMongoose()),
      inject: [MongooseService],
    },
  ],
  exports: [ADMIN_GOVERNANCE_PORT],
})
export class AdminModule {}
