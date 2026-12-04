# CloudsKit

**One foundation. Many products.**

Every new product starts with the same few days of work: accounts and sessions, an API, a
database, a web app wired to it, a mobile shell, Docker and environment files, and the agent
context that tells your AI assistant how it all fits together. CloudsKit does that part in
minutes. It generates it from versioned, tested building blocks, so you start on the work that
makes your product different.

```bash
clouds-kit create fullstack taskflow
cd taskflow
clouds-kit kit add records --target api --set name=tasks --set fields="title:string,done:boolean,due:date?"
clouds-kit kit add records --target web --set name=tasks --set fields="title:string,done:boolean,due:date?" --set page=example
clouds-kit dev
```

That gives you a NestJS API with email/password accounts and a `/tasks` REST resource scoped to
the signed-in user, a Next.js app behind sign-in with a working tasks page, a Flutter app shell
that signs in to the same API, a `docker compose` setup with Postgres, and `.kiro/` steering so
your agent knows the codebase from its first prompt.

Run the same commands with `name=expenses` and different fields and you have a different
product on the same foundation.

## What makes it different from a template

- **It keeps a record.** Every file CloudsKit writes goes into `.cloudskit/kit.lock.json`
  with its hash and owner: `generated` (CloudsKit maintains it), `scaffold` (yours from day one) or
  `example` (a starting point you own). `clouds-kit doctor` tells you what drifted.
- **It upgrades.** `clouds-kit kit upgrade records` follows a declared upgrade path. Files you
  edited are never overwritten: the new version lands next to them as `.kit-new`.
- **It is transactional.** Every change is journaled. If anything fails halfway, nothing is
  left behind, and `clouds-kit kit recover` restores an interrupted operation.
- **It works on existing apps.** `kit add` installs a capability into an app CloudsKit didn't
  create, after you describe the app's conventions once in `.cloudskit/profile.json`.
- **Clients and servers agree.** Each capability has a versioned wire contract (`auth.http/v1`,
  `records.http/v1`, …) with fixtures. `doctor --verify` checks that every client in a project
  speaks the same contract major as its API, and runs each app's typecheck, tests and build.
- **Your app keeps its own rules.** No design system is forced on you, tenancy is never guessed,
  and secrets never get default values.

## Quick start

Needs Node.js 20.19+, pnpm 10 and Git. Flutter 3.44+ for the mobile app, Docker for `compose`.

```bash
git clone https://github.com/Misty-clouds/clouds-kit.git
cd clouds-kit
pnpm install
pnpm build
(cd packages/kit && npm link)
clouds-kit kit list
```

`npm link` puts `clouds-kit` on your PATH. If npm can't write global packages, use
`alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"` from the clone instead.

Then create a project. On a terminal, `create` asks which apps you want. In scripts and CI, pass
`--yes` or role flags such as `--web nextjs --mobile none`:

```bash
clouds-kit create fullstack taskflow
cd taskflow
clouds-kit dev                       # API on :3000, web on :3001
```

Open http://localhost:3001 and create an account. To run everything in containers instead:

```bash
cp .env.example .env                 # then fill in the secrets: no defaults, on purpose
docker compose up --build
```

## Building blocks

| Kind | Available | Status |
| --- | --- | --- |
| Blueprints (whole projects) | `fullstack` (API + web + mobile + Docker + Kiro), `auth-app`, `documents-app` | Works |
| Capabilities (features for every app) | `auth` (email/password, cookie sessions for browsers, bearer tokens for native), `records` (per-user CRUD for any resource, file or Postgres storage with generated schema), `documents` (private file storage on S3-compatible buckets) | Works for NestJS, Next.js and Flutter |
| Starters (single apps) | `nestjs-api` (NestJS 11), `nextjs-web` (Next.js 16), `flutter-app` (Material 3 shell) | Works |
| Agent skills | `clouds-kit`, `documents-integration`, `nestjs-capability`, installed with `clouds-kit skills install` | Works |
| CI and infrastructure presets | GitHub Actions workflows and deploy configuration generated from versioned presets | Draft: schema only, no command yet |

### `records`: a REST resource in one command

```bash
clouds-kit kit add records --target api --set name=expenses \
  --set fields="title:string,amount:number,category:string,spentOn:date" --set store=postgres
```

Field types are `string`, `number`, `boolean` and `date`. Add `?` for optional. The API gets
`GET/POST /expenses` and `GET/PATCH/DELETE /expenses/:id`, every row scoped to the signed-in user,
with validation errors per field. With `store=postgres` the table is generated from the fields
(typed columns, `NOT NULL` where required, an owner index) and migrated idempotently on boot.
`node dist/expenses/records.postgres.js --print` shows the SQL. On the web side you get typed
TanStack Query hooks, and with `--set page=example` a table and form page.

## Examples: TaskFlow and Spendly

Two different products on one foundation, both generated by [`scripts/showcase.sh`](scripts/showcase.sh):

- [`examples/taskflow`](examples/taskflow): tasks (`title`, `done`, `due`) with a dashboard of open,
  done and overdue work.
- [`examples/spendly`](examples/spendly): expenses (`title`, `amount`, `category`, `spentOn`)
  with a monthly total and a spend-by-category breakdown.

Everything except each dashboard, the app name and the sidebar link was written by CloudsKit.
[`examples/README.md`](examples/README.md) lists the hand-written files and shows how to run both
apps side by side.

## Built with Kiro

This repository is developed with [Kiro](https://kiro.dev), and the projects it generates are
Kiro-ready:

- **Steering:** [`.kiro/steering/`](.kiro/steering/) holds the rules and architecture of
  CloudsKit itself (boundaries, release rules, how to verify a change). Kiro loads them on every
  interaction, or when matching files are open.
- **Specs:** [`.kiro/specs/`](.kiro/specs/) holds the features built spec-first, with
  requirements in EARS form, a design and a task plan, for example
  [`records-flutter`](.kiro/specs/records-flutter/) and the
  [`showcase-apps`](.kiro/specs/showcase-apps/) behind the TaskFlow and Spendly demos.
- **Generated projects:** `create fullstack` writes `.kiro/steering/` (product, tech and structure,
  filled in for the apps you chose) and `.kiro/hooks/` that run the right checks when you save, so
  Kiro understands a new project from its first prompt.

## Commands

| Command | Does |
| --- | --- |
| `create <blueprint> <name>` | A whole project in one transaction: `--backend\|--web\|--mobile <framework\|none>` or `--yes`, `--set [app:]path=value`, `--no-examples`, `--dry-run`. Package installs run after commit. |
| `create <starter> <dir>` | A single app from a versioned starter, with its profile and lock. |
| `dev [--only a,b] [--print]` | At a project root: each app's dev command with ports, API URLs and CORS wired. Flutter only with `--only`. |
| `kit list` / `kit info <id>` | What's available, and whether *this* project is compatible. |
| `kit add <capability\|module>` | Plans and applies an install (`--target <app>`, `--set option=value`, `--dry-run`). A capability resolves to the target app's framework. |
| `kit upgrade <capability\|module>` | Upgrades along a declared path. Edited files get `.kit-new`. |
| `kit recover` | Restores every file touched by an interrupted operation. |
| `doctor [--verify]` | Integrity checks. `--verify` also runs each app's typecheck, tests and build, and checks contract compatibility. |
| `skills list` / `skills install` | Portable agent skills matched to each app's framework. |
| `profile init\|show`, `project init\|show\|sync\|install` | Describe an existing app or multi-app repository so `kit add` can target it. |
| `release [--check]` | Maintainers: build immutable artifacts and the catalog. |

Catalog source: `--catalog <dir | git+url#ref>` or `CLOUDS_KIT_CATALOG`. Defaults to this checkout.

## How it works

1. Building blocks live as source in `starters/`, `capabilities/<id>/modules/`, `blueprints/` and
   `skills/`.
2. `release` packs each version into an immutable, checksummed artifact under `releases/` and
   indexes it in `catalog/catalog.json`. The CLI reads only the catalog and verifies every
   checksum.
3. `kit add` plans, previews (`--dry-run`) and applies an install as one journaled transaction,
   rendering templates from the app's profile.
4. Blueprints compose pinned starters and modules into a multi-app project, write
   `contracts/contracts.json`, and verify that clients and servers are compatible.

Read more in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), the decisions in
[docs/adr/](docs/adr/README.md), the plan in [docs/ROADMAP.md](docs/ROADMAP.md) and the proofs
in [docs/VERIFICATION.md](docs/VERIFICATION.md).

## Repository layout

```text
packages/kit/            the clouds-kit CLI and engine (plan, journal, lock, release, verify, dev)
capabilities/<id>/       capability.json, wire contract and fixtures, runtime packages, framework modules
starters/<id>/           single-app starters
blueprints/<id>/         multi-app project compositions
skills/<name>/           portable agent skills
releases/, catalog/      immutable released artifacts and their index
scripts/pilot*.sh        end-to-end proofs with real installs
examples/                TaskFlow and Spendly, generated by scripts/showcase.sh
.kiro/                   Kiro steering and specs for developing CloudsKit
```

## Contributing

Start with [AGENTS.md](AGENTS.md) (the rules and the definition of done) and
[CONTRIBUTING.md](CONTRIBUTING.md) (what to version and which checks to run).

## License

[MIT](LICENSE)
