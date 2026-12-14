# Railway Ticket Booking — Server (`server/`)

Independent NestJS (Express adapter) modular-monolith REST API for the Railway Ticket Booking System.

- **Instructions:** [server/AGENTS.md](AGENTS.md) and root [AGENTS.md](../AGENTS.md)
- **Database design:** [docs/04-database-design.md](../docs/04-database-design.md)
- **API contract:** [docs/05-api-design.md](../docs/05-api-design.md) and [docs/openapi.yaml](../docs/openapi.yaml)
- **Environment variables:** Copy `.env.example` to `.env` for local development (never commit `.env`).

## Scripts

```bash
npm install
npm run verify     # lint + typecheck + unit tests + build (local mirror of core CI gates)
npm run typecheck
npm test
npm run test:e2e
npm run test:integration   # requires MONGODB_INTEGRATION_URI (real replica set); skips when unset
npm run build
npm run start:dev
```

## Local MongoDB replica set (integration evidence)

```bash
docker compose -f docker-compose.mongo.yml up -d
# wait for rs0 init, then:
# PowerShell: $env:MONGODB_INTEGRATION_URI='mongodb://localhost:27017/?replicaSet=rs0'; npm run test:integration
```

## Notes

- Booking/seat-allocation integrity requires a real MongoDB replica set for transaction + unique-index verification.
- `npm run test:integration` is intentionally skip-safe when `MONGODB_INTEGRATION_URI` is not configured.
