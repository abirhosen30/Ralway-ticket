import { Module } from '@nestjs/common';
import { MongooseService } from '../platform/database/mongoose.service';
import { AdminOperatorsController } from './api/admin-operators.controller';
import { OPERATORS_STORE, OperatorsService } from './application/operators.service';
import { MongoOperatorsAdapter } from './infrastructure/mongo-operators.adapter';

@Module({
  controllers: [AdminOperatorsController],
  providers: [
    {
      provide: OPERATORS_STORE,
      useFactory: (mongooseService: MongooseService) =>
        new MongoOperatorsAdapter(mongooseService.getMongoose()),
      inject: [MongooseService],
    },
    OperatorsService,
  ],
  exports: [OperatorsService, OPERATORS_STORE],
})
export class OperatorsModule {}
