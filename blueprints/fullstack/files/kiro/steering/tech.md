---
inclusion: always
---

# Tech stack

| Part | Path | Stack |
| --- | --- | --- |
| API | `{{apps.api.path}}` | NestJS 11, TypeScript (strict, CommonJS), `node:test` |
{{#if apps.web.present=true}}
| Web | `{{apps.web.path}}` | Next.js 16 App Router, React 19, TanStack Query, TypeScript (strict), `node:test` via `tsx` |
{{/if}}
{{#if apps.mobile.present=true}}
| Mobile | `{{apps.mobile.path}}` | Flutter, Dart, `flutter test` |
{{/if}}
| Database | `docker-compose.yml` | Postgres 16 (`DATABASE_URL` in the API) |
| Tooling | `.cloudskit/` | CloudsKit (`clouds-kit` CLI) |

Each app is its own npm{{#if apps.mobile.present=true}} or Flutter{{/if}} project with its own dependencies. There is no root
workspace: run app commands from the app folder.

## Running

- Development: `clouds-kit dev` from the project root starts the API on {{apps.api.devUrl}}{{#if apps.web.present=true}} and the
  web app on {{apps.web.devUrl}}{{/if}}, with ports, the API address and CORS wired in.
- Containers: `cp .env.example .env`, fill in the secrets, then `docker compose up --build`.
  Secrets (`AUTH_SECRET`, `POSTGRES_PASSWORD`) never get values in a committed file.

## Checks

- API: `cd {{apps.api.path}} && npm test` (compiles, then runs `node:test`), `npm run typecheck`.
{{#if apps.web.present=true}}
- Web: `cd {{apps.web.path}} && npm run typecheck && npm test`.
{{/if}}
{{#if apps.mobile.present=true}}
- Mobile: `cd {{apps.mobile.path}} && flutter analyze && flutter test`.
{{/if}}
- Everything: `clouds-kit doctor --verify` runs every app's checks and the contract compatibility check.

## CloudsKit commands that work

| Command | Use it to |
| --- | --- |
| `clouds-kit kit list` / `kit info <id>` | See released capabilities and modules |
| `clouds-kit kit add <capability> --target <app>` | Add a capability to an app (`--dry-run` previews) |
| `clouds-kit kit upgrade <module> --target <app>` | Move a module to a newer release |
| `clouds-kit kit recover` | Restore files after an interrupted operation |
| `clouds-kit doctor --verify` | Verify every app and the contracts between them |
| `clouds-kit dev` | Run every app in development |
| `clouds-kit project install` | Re-run dependency installs that did not finish |

Do not invent other `clouds-kit` commands; check `clouds-kit --help` when unsure.

## Generated or yours

Every app records what the toolkit wrote in `.cloudskit/kit.lock.json`, with an ownership per file:

- `generated`: owned by the toolkit and **replaced on `kit upgrade`**. Do not edit; change behavior
  in a scaffold file or upgrade the module.
- `scaffold`: created once, then owned by the team (for example `src/auth/auth.providers.ts`). Edit
  freely; upgrades never touch it.
- `example`: unbranded starter screens, owned by the team.

The root `README.md`, `docker-compose.yml`, the Dockerfiles, `.env.example` and `.kiro/` are scaffold
files too.
