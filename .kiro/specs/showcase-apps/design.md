# Design Document: showcase-apps

## Overview

```text
scripts/showcase.sh <dir>
  ├─ clouds-kit create fullstack taskflow --yes
  │    └─ kit add records --target api|web(|mobile) --set name=tasks …
  └─ clouds-kit create fullstack spendly --yes
       └─ kit add records --target api|web(|mobile) --set name=expenses …
examples/taskflow, examples/spendly   ← committed output, plus the hand-written dashboards
```

The script is a proof harness like `scripts/pilot*.sh` (T5 allows shell there). It builds the CLI,
points it at this checkout's catalog the same way the pilots do, and fails on the first error.

## Generation details

- API: `--set store=postgres` for both apps, so the Docker path writes to Postgres. `clouds-kit
  dev` needs `DATABASE_URL`, so document `docker compose up postgres -d` first, or use the file
  store for `dev` and Postgres for Compose if the records module supports switching by
  environment. Check `records-nestjs/module.json` and pick whichever works without code changes.
- Web: `--set page=example`, which gives `/tasks` or `/expenses` with a table and form.
- Ports: TaskFlow keeps the blueprint defaults. Spendly uses `--set api:server.port=…` and a web
  port that doesn't clash (check `clouds-kit create --help` and `dev.ts` for how ports are set).
  The Compose files publish different host ports too (edit the scaffold `.env` or compose
  file).

## Hand-written files (app-owned)

| App | File | Change |
| --- | --- | --- |
| both | `apps/web/app/layout.tsx`, `components/app-frame.tsx` | app name, `<title>` |
| both | `apps/web/lib/navigation.ts` | nav entry for the resource page, if the module did not add one |
| TaskFlow | `apps/web/app/page.tsx` | dashboard: open / done / due-or-overdue counts, empty state |
| Spendly | `apps/web/app/page.tsx` | dashboard: month total, category bar list |
| both | `apps/api/src/auth/auth.providers.ts` | `cookieName` = `<app>_session`, so both apps stay signed in side by side on localhost |
| both | `apps/mobile/lib/main.dart` | `ShellDestination` for the records screen (Requirement 4) |

The dashboards are client components that call the list hook from the generated
`records-next` code. Read its exports, don't guess them. Computation is pure functions in
`apps/web/lib/dashboard.ts` with a `node:test` unit test, so `doctor --verify` exercises them.
Styling uses only the classes in the blueprint's `globals.css`, plus a few new ones added to that
app-owned file.

## Deviations found while implementing

- **`dev` and Postgres.** `records-nestjs` has no store switch by environment (`store` is fixed at
  install), so `clouds-kit dev` uses the project's Postgres container: `docker compose up -d
  postgres` plus `DATABASE_URL` in the git-ignored `apps/api/.env`, which the API's dev script
  reads. Documented in `examples/README.md`.
- **Spendly's Compose ports** are set by the script in the scaffold `.env.example` (the only place
  Compose reads them); `create --set …server.port` sets only the dev ports. Spendly's generated
  README still names the blueprint's default ports.
- **App name** also appears in the example sign-in page (`apps/web/app/sign-in/page.tsx`), so it
  was changed there too.
- **Requirement 4 / task 5**: `records-flutter` is not in the catalog on this branch and the
  fullstack default is `--mobile none`, so the script prints a skip notice and there is no
  `apps/mobile` to edit.
- **`verification.json`** is machine-local and ignored through `examples/.gitignore`; run
  `clouds-kit doctor --verify` after cloning.

## Commit layout in `examples/`

Commit the generated projects after `.gitignore` filtering. Add `examples/README.md` explaining
that the folders are output of `scripts/showcase.sh` plus the files in the table above, and that
they are not released assets (T11: never put them in `releases/` or the catalog).
