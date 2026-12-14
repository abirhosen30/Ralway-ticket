# Railway Ticket Booking — Client (`client/`)

Independent Next.js (App Router, React, TypeScript) web client for the Railway Ticket Booking System.

- **Instructions:** [client/AGENTS.md](AGENTS.md) and root [AGENTS.md](../AGENTS.md)
- **UI/UX design:** [docs/06-ui-ux-design.md](../docs/06-ui-ux-design.md)
- **API contract:** [docs/openapi.yaml](../docs/openapi.yaml)
- **Environment variables:** Copy `.env.example` to `.env.local` for local development (never commit `.env*` secrets).

## Scripts

```bash
npm install
npm run verify     # lint + typecheck + unit tests + build (local mirror of core CI gates)
npm run typecheck
npm test
npm run build
npm run dev
```

## End-to-end & accessibility tests (TC-020)

```bash
npm run test:e2e:install   # one-time: install Chromium
npm run test:e2e           # starts `npm run dev` unless E2E_BASE_URL points to a running client
```

- `e2e/home.spec.ts` covers keyboard-operable journey search and accessible error alerts.
- `e2e/a11y.spec.ts` runs `axe-core` WCAG 2.1 AA checks on public pages.
- Authenticated passenger/staff journeys still require a running `server/` + MongoDB; those specs are not yet added (see `docs/07-security-testing.md`).
