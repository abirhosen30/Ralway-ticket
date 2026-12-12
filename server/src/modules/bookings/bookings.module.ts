import { Module } from '@nestjs/common';
import { BookingsController } from './api/bookings.controller';
import { BOOKING_STORE, BookingsService } from './application/bookings.service';

@Module({
  controllers: [BookingsController],
  providers: [
    {
      provide: BOOKING_STORE,
      useValue: null,
    },
    BookingsService,
  ],
  exports: [BookingsService, BOOKING_STORE],
})
export class BookingsModule {}
