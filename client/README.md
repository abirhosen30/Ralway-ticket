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
