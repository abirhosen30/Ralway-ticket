import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { getMessages } from '@/lib/i18n';
import './globals.css';

export const metadata: Metadata = {
  title: 'Railway Ticket Booking System',
  description:
    'Search scheduled trains, select seats from advisory availability, and book tickets across Bangladesh.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  const t = getMessages();

  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          {t.skipToContent}
        </a>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand">
              {t.brandName}
            </Link>
            <nav aria-label="Primary" className="nav-links">
              <Link href="/trips">{t.navSearch}</Link>
              <Link href="/bookings">{t.navBookings}</Link>
              <Link href="/auth/login">{t.navSignIn}</Link>
            </nav>
          </div>
        </header>
        <main id="main-content">{children}</main>
        <footer className="site-footer">
          <p>{t.footerNotice}</p>
        </footer>
        <div
          id="live-announcer"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        />
      </body>
    </html>
  );
}
