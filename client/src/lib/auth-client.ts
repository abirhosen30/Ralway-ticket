import { createAuthClient } from 'better-auth/client';
import { adminClient, twoFactorClient } from 'better-auth/client/plugins';

/**
 * Better Auth browser client configured for httpOnly cookie sessions (ADR-0013).
 * Never stores tokens in localStorage or sessionStorage.
 */
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/api\/v1$/, '') ?? '',
  fetchOptions: {
    credentials: 'include',
  },
  plugins: [
    adminClient(),
    twoFactorClient({
      twoFactorPage: '/auth/two-factor',
    }),
  ],
});
