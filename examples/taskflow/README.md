# taskflow

Created with CloudsKit from the `fullstack` blueprint (0.1.0). This README is
yours: rewrite it as the project grows.

| App | Path | Framework | Local URL |
| --- | --- | --- | --- |
| api | `apps/api` | nestjs | http://localhost:3000 |
| web | `apps/web` | nextjs | http://localhost:3001 |
| postgres | `docker-compose.yml` | postgres 16 | localhost:5432 (compose only) |

There are two ways to run it. Both start the same apps from the same code.

## 1. Development: `clouds-kit dev`

Needs Node 22+. Dependencies were installed by `create` (if not: `clouds-kit project install --all`).

```bash
clouds-kit doctor --verify      # every app's checks, plus contract compatibility
clouds-kit dev                  # each app's own dev command, with ports, API address and CORS wired in
```

Open http://localhost:3001, create an account, and you land in the signed-in app.

Code reloads on save. In development the API keeps accounts in `apps/api/.data/` (git-ignored)
and generates its own signing secret there, so there is nothing to configure.

## 2. Containers: `docker compose up`

Needs Docker. Production builds of the API and the web app, plus Postgres 16.

```bash
cp .env.example .env            # then fill in AUTH_SECRET and POSTGRES_PASSWORD
docker compose up --build
```

`.env.example` has no secret values on purpose, and compose refuses to start until `.env` sets them.
Generate them with `openssl rand -base64 32` (AUTH_SECRET) and `openssl rand -hex 24`
(POSTGRES_PASSWORD).

Open http://localhost:3001 (use `localhost`, not `127.0.0.1`: the API allows exactly that origin)
and create an account. The web image is built to call the API at `http://localhost:3000`; if you
change `API_PORT` or `WEB_PORT` in `.env`, run `docker compose up --build` again.

| Service | Image | Published on | Notes |
| --- | --- | --- | --- |
| postgres | `postgres:16` | 127.0.0.1:5432 | Data in the `postgres-data` volume; health-checked |
| api | `apps/api/Dockerfile` | localhost:3000 | `NODE_ENV=production`, `DATABASE_URL` points at postgres |
| web | `apps/web/Dockerfile` | localhost:3001 | `next start` |

`docker compose down` stops everything; `docker compose down -v` also deletes the data volumes.

In production mode the session cookie is `Secure`. Browsers accept that on `http://localhost`
(Chrome, Firefox and Edge do; if yours does not, use one of those or run behind HTTPS).

Want only the database while developing? `docker compose up -d postgres`, then set `DATABASE_URL`
in `apps/api/.env` to `postgres://app:<POSTGRES_PASSWORD>@localhost:5432/taskflow`.

## Task attachments

Every task can hold files (the `documents` capability). The browser uploads straight to a private
S3-compatible bucket through short-lived URLs the API signs; the API keeps the file list in Postgres
(`task_documents`) and scopes it to the signed-in user, like tasks.

- **Docker Compose** runs a local MinIO bucket for you: set `MINIO_ROOT_PASSWORD` in `.env`
  (`openssl rand -hex 24`). The bucket is published on `localhost:${MINIO_PORT:-9000}`.
- **`clouds-kit dev`**: `docker compose up -d postgres minio minio-init`, then in `apps/api/.env` set
  `DOCUMENTS_S3_BUCKET=taskflow-documents`, `DOCUMENTS_S3_ACCESS_KEY_ID=taskflow`,
  `DOCUMENTS_S3_SECRET_ACCESS_KEY=<MINIO_ROOT_PASSWORD>`, `DOCUMENTS_S3_ENDPOINT=http://localhost:9000`,
  `DOCUMENTS_S3_REGION=us-east-1` and `DOCUMENTS_S3_FORCE_PATH_STYLE=true`.
- **Production**: point the same variables at a real bucket (R2, S3) with bucket-scoped credentials.
  Without them the app still runs and the attachments panel says storage isn't configured.

## Accounts and sessions

The API (`apps/api/src/auth/`) implements the `auth.http/v1` contract: sign-up, sign-in, the
current user and sign-out. Browsers get an httpOnly cookie and never see a token; the mobile app gets a
bearer token. Every request then carries `request.user`, which other capabilities use to scope their
data. Protect your own routes with `@UseGuards(RequireAuth)`.

Accounts are stored by a development user store (a JSON file under `.data/`, a volume in compose).
Before you deploy, replace it in `apps/api/src/auth/auth.providers.ts` with a store backed by
your database.

## Add a feature

```bash
clouds-kit kit list
clouds-kit kit add <capability> --target api
clouds-kit kit add <capability> --target web
```

Each command previews with `--dry-run`, installs in one transaction, and records what it wrote in the
app's `.cloudskit/kit.lock.json`. `clouds-kit kit upgrade` moves a module to a newer release and
`clouds-kit kit recover` restores files after an interrupted operation.

## Working with Kiro

`.kiro/steering/` (`product.md`, `tech.md`, `structure.md`) gives Kiro's agent the stack, the layout and
the commands above. `.kiro/hooks/` asks the agent to run the checks after it edits API or web code
or the contracts. All of it is yours to edit.

## What the toolkit owns

- `.cloudskit/` records what was created: `project.json` (yours to edit) and `project.lock.json`
  (the toolkit's).
- `contracts/contracts.json` is generated from the app locks: which app provides each API contract and
  which apps consume it.
- Module files listed in each app's `.cloudskit/kit.lock.json` as `generated` are replaced by
  `clouds-kit kit upgrade`; don't edit them. `scaffold` files (such as `auth.providers.ts`), the
  example screens, the Dockerfiles, `docker-compose.yml`, `.kiro/` and this README are yours.
