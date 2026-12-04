# CloudsKit

**One foundation. Many products.**

Every new product starts with the same work: accounts and sessions, an API, a database, a web
app wired to that API, a mobile app, Docker and environment files, and the context your AI
assistant needs to understand it all. CloudsKit generates that foundation from versioned,
tested building blocks in minutes, so you spend your time on what makes your product different.

```text
                        clouds-kit create fullstack
                                     │
          ┌──────────────────────────┴──────────────────────────┐
          │  NestJS API + accounts · Next.js app behind sign-in │
          │  Flutter app (optional) · Postgres · Docker Compose │
          │  .kiro steering and hooks · lock, journal, doctor   │
          └──────────────────────────┬──────────────────────────┘
                 kit add records     │     kit add records
           name=tasks ┌──────────────┴──────────────┐ name=expenses
                      ▼                             ▼
                  TaskFlow                       Spendly
             title · done · due      title · amount · category · spentOn
```

## Two products in five commands each

**TaskFlow**, a task tracker:

```bash
clouds-kit create fullstack taskflow
cd taskflow
clouds-kit kit add records --target api --set name=tasks --set fields="title:string,done:boolean,due:date?"
clouds-kit kit add records --target web --set name=tasks --set fields="title:string,done:boolean,due:date?" --set page=example
clouds-kit dev
```

Open http://localhost:3001, create an account and go to `/tasks`. You have:

- a **NestJS API** with email/password accounts (scrypt hashes, signed httpOnly cookie sessions for
  browsers, bearer tokens for native apps) and a `/tasks` REST resource. Every row belongs to the
  signed-in user, and validation errors are reported per field.
- a **Next.js app** behind sign-in, with typed TanStack Query hooks and a tasks page: a table, a
  create/edit form generated from your fields, and inline toggles.
- **Docker Compose** with Postgres 16, multi-stage Dockerfiles for the API and web app, and an
  `.env.example` whose secrets are deliberately empty.
- **Kiro steering and hooks** written for this project, so your agent knows the stack and its
  rules from the first prompt.

**Spendly**, an expense tracker, is the same commands with a different resource:

```bash
clouds-kit create fullstack spendly
cd spendly
clouds-kit kit add records --target api --set name=expenses --set fields="title:string,amount:number,category:string,spentOn:date" --set store=postgres
clouds-kit kit add records --target web --set name=expenses --set fields="title:string,amount:number,category:string,spentOn:date" --set page=example
```

With `store=postgres`, the `expenses` table is **generated from the field list**: typed columns,
`NOT NULL` where a field is required, an owner index and timestamps. It is migrated idempotently
when the API boots. `node dist/expenses/records.postgres.js --print` shows the SQL.

Both finished apps, each with a hand-written dashboard on top, are in [`examples/`](examples/).
Regenerate them from scratch with [`scripts/showcase.sh`](scripts/showcase.sh).

## Quick start

Needs Node.js 20.19+, pnpm 10 and Git. Docker for Compose, and Flutter 3.44+ for the mobile app.

```bash
git clone https://github.com/Misty-clouds/clouds-kit.git
cd clouds-kit
pnpm install
pnpm build
(cd packages/kit && npm link)
clouds-kit kit list
```

`npm link` puts `clouds-kit` on your PATH. If npm can't write global packages, run
`alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"` from the clone instead.

`clouds-kit create fullstack <name>` asks which apps you want. In scripts and CI, pass `--yes`
or role flags such as `--web nextjs --mobile flutter`. Then run the project either way:

```bash
clouds-kit dev                       # API on :3000, web app on :3001, CORS and URLs wired

cp .env.example .env                 # or in containers: fill in the two secrets first
docker compose up --build
```

Use Chrome at `http://localhost:3001`. Under Compose the session cookie is `Secure`, which Chrome
accepts on localhost.

## Mobile

Add `--mobile flutter` to `create fullstack` for a Material 3 Flutter app that signs in to the same
API with bearer tokens. Give it the same resource:

```bash
clouds-kit kit add records --target mobile --set name=tasks --set fields="title:string,done:boolean,due:date?" --set screen=example
```

You get Dart models and a repository for the same contract, a `ChangeNotifier` controller whose
create, update and delete change the list at once and roll back if the request fails, and an
optional list-and-form screen built from your fields. Add the screen to the app shell's
destinations, as the module's next steps show.

## Not just a template

A template is copied once and then forgotten. CloudsKit keeps track of what it wrote:

- **A lock file.** Every generated file is recorded in `.cloudskit/kit.lock.json` with its hash and
  owner: `generated` (CloudsKit maintains it) or `scaffold` (yours from day one).
  `clouds-kit doctor` reports drift.
- **Upgrades.** `clouds-kit kit upgrade records` follows a declared upgrade path. Files you
  edited are never overwritten: the new version lands next to them as `.kit-new`.
- **Transactions.** Every change is journaled. If something fails halfway, nothing is left
  behind, and `clouds-kit kit recover` restores an interrupted operation.
- **Contracts.** Each capability has a versioned wire contract (`auth.http/v1`, `records.http/v1`)
  with JSON fixtures that the NestJS, Next.js and Dart code are all tested against.
  `doctor --verify` checks that every client uses the same contract major as its API, and runs each
  app's typecheck, tests and build.
- **Existing apps too.** `kit add` installs a capability into an app CloudsKit didn't create, after
  you describe its conventions once with `clouds-kit profile init`.
- **Your rules stay yours.** No design system is imposed, tenancy is never guessed, and secrets
  never get default values.

## Built with Kiro

CloudsKit is developed with [Kiro](https://kiro.dev), and every project it generates is ready
for Kiro.

**In this repository**

- [`.kiro/specs/`](.kiro/specs/) holds features built spec-first, each as requirements (user
  stories with EARS acceptance criteria), a design and a task plan with every task ticked off:
  - [`records-flutter`](.kiro/specs/records-flutter/): the Flutter client for `records`
  - [`showcase-apps`](.kiro/specs/showcase-apps/): TaskFlow and Spendly
- [`.kiro/steering/`](.kiro/steering/) holds CloudsKit's own rules: the boundaries every change
  respects, how releases work and how a change is verified.
- [`.kiro/hooks/`](.kiro/hooks/) enforces them as the agent works: a changed building block must
  get a version bump and a fresh release, engine edits are typechecked and tested, and docs keep
  honest status labels.

**In every generated project**

- `.kiro/steering/product.md`, `tech.md` and `structure.md`, written for the apps you chose. They
  include which files CloudsKit maintains and which are yours.
- `.kiro/hooks/` that run the API tests, typecheck the web app and run `clouds-kit doctor --verify`
  after the agent changes the matching files.

## Building blocks

| Kind | Available | Status |
| --- | --- | --- |
| Blueprints (whole projects) | `fullstack` (API, web, optional mobile, Postgres, Docker, Kiro), `auth-app`, `documents-app` | Works |
| Capabilities | `auth`: email/password accounts with cookie or bearer sessions · `records`: per-user CRUD for any resource, file or Postgres storage · `documents`: private file storage on S3-compatible buckets | Works for NestJS, Next.js and Flutter |
| Starters (single apps) | `nestjs-api` (NestJS 11), `nextjs-web` (Next.js 16), `flutter-app` (Material 3) | Works |
| Agent skills | `clouds-kit`, `documents-integration`, `nestjs-capability`, via `clouds-kit skills install` | Works |
| CI and infrastructure presets | GitHub Actions and deploy configuration from versioned presets | Draft: schema only, no command yet |

Field types for `records` are `string`, `number`, `boolean` and `date` (`yyyy-mm-dd`). A `?`
suffix makes a field optional. One `records` resource per app for now.

## Commands

| Command | Does |
| --- | --- |
| `create <blueprint> <name>` | A whole project in one transaction: role flags (`--backend\|--web\|--mobile <framework\|none>`) or `--yes`, `--set [app:]path=value`, `--dry-run`. Package installs run after commit. |
| `create <starter> <dir>` | A single app from a starter, with its profile and lock. |
| `kit add <capability\|module>` | Plans and applies an install (`--target <app>`, `--set option=value`, `--dry-run`). A capability resolves to the target app's framework. |
| `kit upgrade <capability\|module>` | Upgrades along a declared path. Edited files get `.kit-new`. |
| `kit recover` | Restores every file touched by an interrupted operation. |
| `kit list` / `kit info <id>` | What's available, and whether *this* project is compatible. |
| `dev [--only a,b] [--print]` | At a project root: every app's dev command with ports, API URLs and CORS wired. |
| `doctor [--verify]` | Integrity checks. `--verify` also runs each app's typecheck, tests and build, and checks contract compatibility. |
| `skills list` / `skills install` | Portable agent skills matched to each app's framework. |
| `profile init\|show`, `project init\|show\|sync\|install` | Describe an existing app or multi-app repository so `kit add` can target it. |
| `release [--check]` | Maintainers: build immutable artifacts and the catalog. |

## How it works

1. **Source.** Building blocks live in `starters/`, `capabilities/<id>/modules/`, `blueprints/` and
   `skills/`.
2. **Release.** `release` packs each version into an immutable, checksummed artifact under
   `releases/` and indexes it in `catalog/catalog.json`. The CLI reads only the catalog and checks
   every checksum.
3. **Install.** `kit add` plans an install, previews it with `--dry-run` and applies it as one
   journaled transaction, rendering templates from the app's profile.
4. **Compose.** Blueprints combine pinned starters and modules into a multi-app project, write
   `contracts/contracts.json` and check that clients and servers are compatible.

The flows in this README are proven end to end with real installs, real browsers and real
Postgres (`scripts/pilot*.sh`, `scripts/showcase.sh`). Results, and what is not yet verified, are
recorded in [docs/VERIFICATION.md](docs/VERIFICATION.md). The design is
in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), the decisions in [docs/adr/](docs/adr/README.md),
and what comes next in [docs/ROADMAP.md](docs/ROADMAP.md).

## Repository layout

```text
packages/kit/            the clouds-kit CLI and engine (plan, journal, lock, release, verify, dev)
capabilities/<id>/       wire contract and fixtures, runtime packages, NestJS/Next.js/Flutter modules
blueprints/<id>/         multi-app project compositions
starters/<id>/           single-app starters
skills/<name>/           portable agent skills
releases/, catalog/      immutable released artifacts and their index
examples/                TaskFlow and Spendly, generated by scripts/showcase.sh
scripts/                 showcase.sh and the pilot*.sh end-to-end proofs
.kiro/                   specs, steering and hooks for developing CloudsKit
```

## Contributing

Start with [AGENTS.md](AGENTS.md), which has the rules and the definition of done, and
[CONTRIBUTING.md](CONTRIBUTING.md), which covers what to version and which checks to run.

## License

[MIT](LICENSE)
