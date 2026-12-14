import { RATE_LIMIT_KEY } from '../src/modules/platform/security/rate-limit.guard';
import { BookingsController } from '../src/modules/bookings/api/bookings.controller';
import { TripsController } from '../src/modules/scheduling/api/trips.controller';

describe('Rate limit metadata', () => {
  it('protects booking create and cancel endpoints', () => {
    expect(Reflect.getMetadata(RATE_LIMIT_KEY, BookingsController.prototype.createBooking)).toMatchObject({
      name: 'booking-create',
      limit: 10,
    });
    expect(Reflect.getMetadata(RATE_LIMIT_KEY, BookingsController.prototype.cancelBooking)).toMatchObject({
      name: 'booking-cancel',
      limit: 20,
    });
  });

  it('protects trip search and seat-map endpoints', () => {
    expect(Reflect.getMetadata(RATE_LIMIT_KEY, TripsController.prototype.searchTrips)).toMatchObject({
      name: 'trip-search',
      limit: 60,
    });
    expect(Reflect.getMetadata(RATE_LIMIT_KEY, TripsController.prototype.getTripSeatMap)).toMatchObject({
      name: 'trip-seat-map',
      limit: 120,
    });
  });
});
