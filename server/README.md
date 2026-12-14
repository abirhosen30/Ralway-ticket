# Railway Ticket Booking — Server (`server/`)

Independent NestJS (Express adapter) modular-monolith REST API for the Railway Ticket Booking System.

- **Instructions:** [server/AGENTS.md](AGENTS.md) and root [AGENTS.md](../AGENTS.md)
- **Database design:** [docs/04-database-design.md](../docs/04-database-design.md)
- **API contract:** [docs/05-api-design.md](../docs/05-api-design.md) and [docs/openapi.yaml](../docs/openapi.yaml)
- **Environment variables:** Copy `.env.example` to `.env` for local development (never commit `.env`).

## Scripts

```bash
npm install
npm run typecheck
npm test
npm run test:e2e
npm run test:integration   # requires MONGODB_INTEGRATION_URI (real replica set); skips when unset
npm run build
npm run start:dev
```

## Notes

- Booking/seat-allocation integrity requires a real MongoDB replica set for transaction + unique-index verification.
- `npm run test:integration` is intentionally skip-safe when `MONGODB_INTEGRATION_URI` is not configured.
