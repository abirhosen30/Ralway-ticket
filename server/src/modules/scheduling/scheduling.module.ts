import { Module } from '@nestjs/common';
import { TripsController } from './api/trips.controller';
import { TRIP_READ_PORT, TripsService } from './application/trips.service';

@Module({
  controllers: [TripsController],
  providers: [
    {
      provide: TRIP_READ_PORT,
      useValue: null,
    },
    TripsService,
  ],
  exports: [TripsService, TRIP_READ_PORT],
})
export class SchedulingModule {}
