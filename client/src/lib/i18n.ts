/**
 * Externalized UI strings for localization readiness (TODO(Q-009): add Bengali 'bn' catalog).
 */
export const MESSAGES_EN = {
  brandName: 'BD Rail Booking',
  skipToContent: 'Skip to main content',
  navSearch: 'Search Trains',
  navBookings: 'My Bookings',
  navSignIn: 'Sign In',
  heroEyebrow: 'Bangladesh Railway · v1',
  heroTitle: 'Book railway tickets with confidence',
  heroSubtitle:
    'Search scheduled departures, choose your seat from live advisory availability, and receive instant confirmation. No online payment is required in v1.',
  searchOriginLabel: 'From Station',
  searchDestinationLabel: 'To Station',
  searchDateLabel: 'Travel Date (Asia/Dhaka)',
  searchSwapLabel: 'Swap origin and destination',
  searchSubmit: 'Search Trains',
  searchErrorSameStation: 'Origin and destination stations must be different.',
  searchErrorInvalidDate: 'Please enter a valid travel date (YYYY-MM-DD).',
  searchAnnounceReady: 'Journey search parameters validated.',
  step1Title: '1. Search trips',
  step1Body: 'Browse scheduled departures by origin, destination, and Dhaka travel date.',
  step2Title: '2. Select seats',
  step2Body: 'View coach seat maps with accessible, non-color-only availability cues.',
  step3Title: '3. Instant confirmation',
  step3Body: 'Seats reserve atomically with zero online payment required in v1.',
  footerNotice: 'Times shown in Asia/Dhaka (UTC+6). Currency: BDT. No online payments or refunds in v1.',
} as const;

export type MessageCatalog = typeof MESSAGES_EN;

export function getMessages(): MessageCatalog {
  return MESSAGES_EN;
}
