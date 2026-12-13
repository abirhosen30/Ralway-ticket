import { Module } from '@nestjs/common';
import { APP_ENV, type AppEnv } from '../platform/config/env.schema';
import { MongooseService } from '../platform/database/mongoose.service';
import { MongoReportsAdapter, REPORTS_STORE } from './mongo-reports.adapter';
import { ReportsController } from './reports.controller';

@Module({
  controllers: [ReportsController],
  providers: [
    {
      provide: REPORTS_STORE,
      useFactory: (env: AppEnv, mongooseService: MongooseService) =>
        env.NODE_ENV === 'test'
          ? null
          : new MongoReportsAdapter(mongooseService.getMongoose()),
      inject: [APP_ENV, MongooseService],
    },
  ],
})
export class ReportsModule {}
