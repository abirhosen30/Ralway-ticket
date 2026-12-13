import { Module } from '@nestjs/common';
import { MongooseService } from '../platform/database/mongoose.service';
import { BookingsController } from './api/bookings.controller';
import { BOOKING_STORE, BookingsService } from './application/bookings.service';
import { MongoBookingStoreAdapter } from './infrastructure/mongo-booking-store.adapter';

@Module({
  controllers: [BookingsController],
  providers: [
    {
      provide: BOOKING_STORE,
      useFactory: (mongooseService: MongooseService) =>
        new MongoBookingStoreAdapter(mongooseService.getMongoose()),
      inject: [MongooseService],
    },
    BookingsService,
  ],
  exports: [BookingsService, BOOKING_STORE],
})
export class BookingsModule {}
