# Showcase apps: TaskFlow and Spendly

Two different products from the same foundation. Both folders are the output of

```bash
scripts/showcase.sh examples        # from the repository root, with examples/ empty
```

which runs only `clouds-kit create fullstack … --yes`, `clouds-kit kit add records …` and
`clouds-kit kit add documents …` (printed as they run) and then `clouds-kit doctor --verify` in each project, plus the hand-written, app-owned
files listed below. They are **not released assets**: nothing here goes into `releases/` or the
catalog (AGENTS T11), and the toolkit never reads this folder.

| App | Resource | Fields | Dev ports (api, web) | Compose ports (api, web, postgres) |
| --- | --- | --- | --- | --- |
| `taskflow` | `tasks`, plus `documents` for task attachments | `title:string,done:boolean,due:date?` | 3000, 3001 | 3000, 3001, 5432 (MinIO 9000) |
| `spendly` | `expenses`, plus `documents` for receipts | `title:string,amount:number,category:string,spentOn:date` | 4000, 4001 | 4000, 4001, 5433 (MinIO 9002) |

Both APIs use `--set store=postgres`; both web apps use `--set page=example` (`/tasks`,
`/expenses`). The mobile records screen is skipped: `records-flutter` is not released yet, and the
fullstack default is `--mobile none`.

## Hand-written files (app-owned)

Everything else is exactly what CloudsKit generated. These files are `example` or `scaffold` files
the project owns, so `clouds-kit doctor` stays clean and upgrades never overwrite them.

| App | File | Change |
| --- | --- | --- |
| Spendly | `.env.example` | `API_PORT=4000`, `WEB_PORT=4001`, `POSTGRES_PORT=5433` (written by the script) |
| both | `apps/web/app/layout.tsx`, `apps/web/components/app-frame.tsx`, `apps/web/app/sign-in/page.tsx` | app name ("TaskFlow", "Spendly") in the page title, the frame and the sign-in greeting |
| both | `apps/web/lib/navigation.ts` | sidebar link to `/tasks` or `/expenses` |
| both | `apps/web/app/globals.css` | a few dashboard classes |
| both | `apps/web/lib/dashboard.ts`, `apps/web/test/dashboard.test.ts` | pure dashboard computations and their `node:test` tests |
| TaskFlow | `apps/web/app/page.tsx` | open / done / due-or-overdue counts, attachment count, empty state |
| TaskFlow | `apps/web/app/tasks/page.tsx`, `apps/web/components/task-attachments.tsx`, `apps/web/lib/attachments.ts`, `apps/web/test/attachments.test.ts` | attachments per task (upload, download, remove); deleting a task removes its files first |
| TaskFlow | `apps/api/src/documents/documents.scope.ts` | files are scoped to the signed-in user (owner key = user id), like tasks |
| TaskFlow | `apps/api/src/documents/documents.providers.ts`, `apps/api/src/documents/documents.postgres.ts` | only `task` subjects; attachment metadata in Postgres (`task_documents`, created on first use); browser URLs signed for `DOCUMENTS_S3_PUBLIC_ENDPOINT` |
| TaskFlow | `docker-compose.yml`, `.env.example` | a local MinIO bucket for attachments (`MINIO_ROOT_PASSWORD`, `MINIO_PORT`) |
| Spendly | `apps/web/app/page.tsx` | this month's total, a per-category bar list (`Intl.NumberFormat`, browser locale) and the receipt count |
| Spendly | `apps/web/app/expenses/page.tsx`, `apps/web/components/expense-attachments.tsx`, `apps/web/lib/attachments.ts`, `apps/web/test/attachments.test.ts` | receipts per expense (upload, download, remove); deleting an expense removes its receipts first |
| Spendly | `apps/api/src/documents/documents.{scope,providers,postgres}.ts` | as TaskFlow, with subject `expense` and the `expense_documents` table |
| Spendly | `docker-compose.yml`, `.env.example` | a local MinIO bucket for receipts (`MINIO_ROOT_PASSWORD`, `MINIO_PORT=9002`) |

## Run them

Install dependencies first (they are not committed): `clouds-kit project install --all` in each
project. Then `clouds-kit doctor --verify`.

### Both at once with `clouds-kit dev`

The records API uses the Postgres store, which needs `DATABASE_URL` (without it the API still
boots in development, but `/tasks` and `/expenses` answer 503). The module has no file-store
fallback by environment, so for development start only the project's Postgres container and point
the API at it through `apps/api/.env` (git-ignored; the API's dev script reads it):

```bash
cd examples/taskflow
cp .env.example .env                       # fill in AUTH_SECRET and POSTGRES_PASSWORD
docker compose up -d postgres              # 127.0.0.1:5432
echo "DATABASE_URL=postgres://app:<POSTGRES_PASSWORD>@localhost:5432/taskflow" > apps/api/.env
clouds-kit dev                             # api :3000, web :3001

cd examples/spendly                        # in a second terminal
cp .env.example .env                       # fill in the secrets (ports are already 4000/4001/5433)
docker compose up -d postgres              # 127.0.0.1:5433
echo "DATABASE_URL=postgres://app:<POSTGRES_PASSWORD>@localhost:5433/spendly" > apps/api/.env
clouds-kit dev                             # api :4000, web :4001
```

The ports come from each project's `.cloudskit/project.json` (`devPort`, set at create time with
`--set api:server.port=4000 --set web:server.port=4001`), so the two never clash. Spendly's
generated README and `apps/api/.env.example` comment still mention 5432 for Postgres; with its
`.env` it is published on 5433.

### Both at once with Docker Compose

```bash
cd examples/taskflow && cp .env.example .env && docker compose up --build -d   # http://localhost:3001
cd examples/spendly  && cp .env.example .env && docker compose up --build -d   # http://localhost:4001
```

Fill in `AUTH_SECRET` (`openssl rand -base64 32`) and `POSTGRES_PASSWORD` (`openssl rand -hex 24`)
in each `.env` first. If you started Postgres for `clouds-kit dev`, Compose reuses it. Stop with
`docker compose down -v`. If a host port is taken (e.g. a local Postgres on 5432), change
`POSTGRES_PORT` (or `API_PORT`/`WEB_PORT`, then rebuild) in that project's `.env`.

### Viewing both in one browser

Browsers do not separate cookies by port, so two apps on `localhost` that both used the default
`session` cookie would sign each other out. These examples give each API its own cookie name in
the app-owned `apps/api/src/auth/auth.providers.ts` (`taskflow_session` and `spendly_session`), so
both stay signed in side by side in one browser.
