# Database and migrations

The server uses Drizzle ORM with PostgreSQL. The schema is code-first in
`apps/server/src/db/schema.ts`; SQL migrations are generated from it and
committed under `apps/server/drizzle/`.

## Baseline

The template ships a single squashed baseline migration
(`apps/server/drizzle/0000_*.sql`) that creates only the better-auth tables
(`user`, `session`, `account`, `verification`). When you adopt the template for a
project with no data yet, you can regenerate the baseline from scratch.

## Workflow

1. Edit `apps/server/src/db/schema.ts`.
2. Generate a migration:

   ```bash
   npm run db:generate
   ```

3. Review the generated SQL under `apps/server/drizzle/`.
4. Apply it:

   ```bash
   npm run db:migrate
   ```

`db:push` exists for local experimentation but should not be used against
shared environments; always commit migrations.

## Environment

`drizzle.config.ts` reads `DATABASE_URL` from the environment. In development
that comes from `apps/server/.env` (loaded by the `db:*` scripts). In containers
it is provided by Compose.

## Migrations in production

The server container runs `db:migrate` on startup before booting (see
`docker/server-entrypoint.sh`). For a controlled rollout you can instead run the
migration as a one-off step before deploying the new image:

```bash
docker compose run --rm server npm run db:migrate -w @repo/server
```

Migrations are additive by default. For destructive changes, ship an
expand → migrate → contract sequence across releases.

## Option B Serving Bundle (`wallet_serving` + `wallet_hop_serving`)

To load the Phase-1 pre-scored serving bundle (`webapp_serving_20261205T153950Z.zip`
or extracted folder) into PostgreSQL:

1. Ensure `DATABASE_URL` is set in the repository root `.env` and migrations are applied:

   ```bash
   npm run db:migrate
   ```

2. Verify SHA-256 checksums against `manifest.json` (optional dry run):

   ```bash
   npm run load:serving -- "E:\downloads\webapp_serving_20261205T153950Z.zip" --verify-only
   ```

3. Bulk-load unindexed via `COPY FROM STDIN`, build the `PRIMARY KEY` and secondary
   indexes (`idx_wallet_serving_class_risk`, `idx_wallet_serving_seed`,
   `idx_hop_wallet`, `idx_hop_parent`, `idx_hop_seed`), run `ANALYZE`, and verify row
   counts (`9,876,867` wallets + `6,965,210` hop edges):

   ```bash
   npm run load:serving -- "E:\downloads\webapp_serving_20261205T153950Z.zip" --replace
   ```

   Re-running the loader against a database whose serving tables already contain
   rows requires `--replace`. If either enabled table (`wallet_serving`, and
   `wallet_hop_serving` when the bundle includes hop edges) already has rows, the
   loader aborts before dropping any index or truncating anything. Passing
   `--replace` truncates both tables before the `COPY` and rebuilds the primary
   key and secondary indexes.

Set `WALLET_DATA_SOURCE=serving` (or leave default `auto`) in `.env` so the API
reads live `S1`–`S6` rule verdicts, `risk_score`, and multi-hop lineage directly
from PostgreSQL.
