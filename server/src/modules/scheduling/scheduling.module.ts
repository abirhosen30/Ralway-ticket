import { Module } from '@nestjs/common';
import { MongooseService } from '../platform/database/mongoose.service';
import { STAFF_TRIP_STORE, StaffTripsController } from './api/staff-trips.controller';
import { TripsController } from './api/trips.controller';
import { TRIP_READ_PORT, TripsService } from './application/trips.service';
import { MongoTripReadAdapter } from './infrastructure/mongo-trip-read.adapter';

@Module({
  controllers: [TripsController, StaffTripsController],
  providers: [
    {
      provide: MongoTripReadAdapter,
      useFactory: (mongooseService: MongooseService) =>
        new MongoTripReadAdapter(mongooseService.getMongoose()),
      inject: [MongooseService],
    },
    {
      provide: TRIP_READ_PORT,
      useExisting: MongoTripReadAdapter,
    },
    {
      provide: STAFF_TRIP_STORE,
      useExisting: MongoTripReadAdapter,
    },
    TripsService,
  ],
  exports: [TripsService, TRIP_READ_PORT, STAFF_TRIP_STORE],
})
export class SchedulingModule {}
