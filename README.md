# CloudsKit

**Start with a shell. Add features. Ship a product.**

CloudsKit builds software the way you would build it by hand, one piece at a time, but every piece
is already written, versioned and tested. Start with a blank app or a shell that only knows how to
sign people in. Then add features one command at a time: data your users own, file uploads and
more. Each feature lands in your API, your web app and your mobile app together. Put enough of them
together and you have a full SaaS, every line of it readable and yours.

```text
  1. START                    2. ADD FEATURES                          3. SHIP
  ───────────────             ──────────────────────────────────       ──────────────────────
  a blank app          ──▶    kit add auth        accounts, sessions   your own product, or
  an auth shell        ──▶    kit add records     any resource         a finished template:
  a fullstack shell    ──▶    kit add documents   private file uploads   · TaskFlow  (tasks)
  (API · web · mobile)        …                   one command each       · Spendly   (expenses)
                                                  across API, web, app   · more coming
```

There are four kinds of building blocks:

| Block | What it is | Example |
| --- | --- | --- |
| **Starter** | A single blank app: framework, config and tests, with no features. | `nestjs-api`, `nextjs-web`, `flutter-app` |
| **Capability** | One feature, implemented for every framework, added with `kit add`. | `auth`, `records`, `documents` |
| **Blueprint** | A shell: starters wired together, with chosen capabilities already in. | `auth-app`, `fullstack` |
| **Template** | A finished product built from the blocks above, ready to run or reshape. | TaskFlow, Spendly |

## 1. Pick a starting point

Start as small or as complete as you like. Every starting point accepts the same features later.

**A blank app.** One framework, nothing else:

```bash
clouds-kit create nestjs-api api        # NestJS 11 API: typed env config, CORS, health check, tests
clouds-kit create nextjs-web web        # Next.js 16 App Router, React 19, TanStack Query
clouds-kit create flutter-app mobile    # Flutter, Material 3, adaptive navigation, widget tests
```

**An auth shell.** An API with accounts, and a web app or mobile app (or both) that you
sign in to, already connected:

```bash
clouds-kit create auth-app myapp --web nextjs --mobile flutter
```

**A fullstack shell.** The auth shell plus everything you need to run it as a real product:
Postgres, Docker Compose, Dockerfiles, an `.env.example` with empty secrets, and Kiro steering and
hooks written for this project:

```bash
clouds-kit create fullstack myapp       # asks: Add a web app? [Y/n]  Add a mobile app (flutter)? [y/N]
```

Whichever you pick, `clouds-kit dev` runs every app with ports, API URLs and CORS already wired.

## 2. Add features

A capability is a feature built once for every framework. `kit add <capability> --target <app>`
picks the right implementation for that app (NestJS, Next.js or Flutter), shows you the plan, and
writes it in one transaction. Add the same capability to the API and to each client, and they speak
the same versioned contract.

### `auth`: accounts and sessions

| Where | What you get |
| --- | --- |
| API | Email/password sign-up and sign-in, scrypt password hashes, signed sessions as httpOnly cookies for browsers and bearer tokens for native apps, and a guard that every other feature uses to know who is signed in. |
| Web | A typed client and hooks: `useSession`, `useSignIn`, `useSignUp`, `useSignOut`. |
| Mobile | Dart models, a repository, a token store and a session controller. |

The shells already include it. Into a blank app: `clouds-kit kit add auth`.

### `records`: any resource your users own

Describe the resource with a name and fields, and CloudsKit generates it end to end:

```bash
clouds-kit kit add records --target api    --set name=invoices --set fields="client:string,amount:number,paid:boolean,due:date?"
clouds-kit kit add records --target web    --set name=invoices --set fields="client:string,amount:number,paid:boolean,due:date?" --set page=example
clouds-kit kit add records --target mobile --set name=invoices --set fields="client:string,amount:number,paid:boolean,due:date?" --set screen=example
```

| Where | What you get |
| --- | --- |
| API | `GET/POST /invoices`, `GET/PATCH/DELETE /invoices/:id`. Every row belongs to the signed-in user, and input is validated against your fields, with errors reported per field. |
| Storage | `store=file` (default), `memory`, or `store=postgres`: the table is generated from your fields, with typed columns, `NOT NULL` where a field is required, an owner index and timestamps, and it is migrated idempotently on boot. |
| Web | Typed hooks: `useRecords`, `useRecord`, `useCreateRecord`, `useUpdateRecord`, `useDeleteRecord`. With `page=example`, a page with a table, a form generated from your fields and inline toggles. |
| Mobile | Dart models and a repository, and a controller whose changes show at once and roll back if the request fails. With `screen=example`, a list-and-form screen. |

Field types are `string`, `number`, `boolean` and `date`. A `?` suffix makes a field optional. One
`records` resource per app for now.

### `documents`: private file uploads

```bash
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web --set page=example
```

| Where | What you get |
| --- | --- |
| API | Uploads straight to an S3-compatible bucket (S3, R2, MinIO) through signed URLs, listing scoped to the user, signed downloads and soft delete. You choose the route, the size limit and the env variable prefix. |
| Web | A typed client, hooks and a server prefetch helper. With `page=example`, a documents page. |
| Mobile | Dart models, a repository and optional Riverpod providers. |

### What one `kit add` does

- **Shows the plan first.** Every option with its value, every file it will create or patch.
  `--dry-run` stops there.
- **Fits your app.** It renders from your app's profile: your folders, your package manager, your
  persistence. In an app CloudsKit didn't create, describe the conventions once with
  `clouds-kit profile init`.
- **Says who owns what.** `generated` files belong to CloudsKit and can be upgraded. `scaffold` and
  example files are yours from the first moment. Pages and screens are always optional examples,
  never required UI.
- **Can be proven.** `clouds-kit doctor --verify` runs each app's typecheck, tests and build, and
  checks that every client uses the same contract version as its API.

## 3. Put them together

Features stack. Starting from one shell, this is a product with accounts, a resource of your own
and file uploads, in an API and a web app:

```bash
clouds-kit create fullstack studio                                       # accounts, Postgres, Docker, Kiro
cd studio
clouds-kit kit add records   --target api --set name=projects --set fields="name:string,budget:number,launch:date?" --set store=postgres
clouds-kit kit add records   --target web --set name=projects --set fields="name:string,budget:number,launch:date?" --set page=example
clouds-kit kit add documents --target api                                # attach files
clouds-kit kit add documents --target web --set page=example
clouds-kit doctor --verify                                               # typecheck, test and build every app
clouds-kit dev                                                           # or: docker compose up --build
```

From here the code is ordinary NestJS, Next.js and Flutter. Write your own screens and logic on
top. Capabilities you added keep upgrading safely, and new ones can be added at any time.

## Made for AI coding agents

CloudsKit generates the foundation. You and your coding agent build the product on top. The
generated code is written so that an agent (Kiro, or any other) can pick it up from the first
prompt and take it further, safely.

- **Plain, conventional code.** Generated code is ordinary NestJS modules, Next.js routes with
  TanStack Query hooks, and Dart classes. There is no CloudsKit runtime, DSL or magic to learn: an
  agent reads it like any other codebase.
- **Instructions ship with the code.** Every app has an `AGENTS.md`. Every `fullstack` project has
  `.kiro/steering/` with `product.md`, `tech.md` and `structure.md`, written for the apps you
  chose. They cover where each kind of code goes, how to add an API module or a page, which
  `clouds-kit` commands really exist, and how to check the work.
- **The agent knows what it may change.** `.cloudskit/kit.lock.json` marks every file
  `generated` (CloudsKit's: change it through an upgrade), `scaffold` or `example` (yours: rewrite
  freely). The steering says so in plain words, so an agent restyles and extends your files without
  breaking the ones CloudsKit upgrades.
- **Theming lives in one file.** The web screens are unbranded and use base HTML elements plus a
  dozen plain class names (`card`, `muted`, `page-header`…), all styled from CSS variables in the
  app-owned `app/globals.css`. Change `--accent`, `--radius` or the colors there and every page
  follows: the sign-in page, the shell and the pages each `kit add` brings later. The Flutter app
  takes its whole Material 3 theme from one seed color in `lib/app/theme.dart`.
- **Checks run as the agent works.** The generated `.kiro/hooks/` run the API tests, typecheck and
  test the web app, and run `clouds-kit doctor --verify` after the agent edits the matching
  files. Contract fixtures catch a client and an API drifting apart.
- **Features over hand-written copies.** The steering tells the agent to reach for a released
  capability (`clouds-kit kit list`) before writing an equivalent by hand, so your product grows
  from tested blocks. For other agents, `clouds-kit skills install` adds portable skills that teach
  the same workflow.

So a prompt like this is a small, safe change instead of a rewrite:

> Rebrand this app as Studio: a deep green accent, rounder cards, and a Projects link in the
> sidebar.

It touches only `app/globals.css` (three variables) and `lib/navigation.ts` (one line). Both
files are yours, so `clouds-kit doctor` reports no drift and future upgrades leave them alone.

## Templates: finished products

Templates are complete products built only from the blocks above, plus a little hand-written,
app-owned code. Use them to see what a finished CloudsKit app looks like, or as a head start.

| Template | What it is | Built from |
| --- | --- | --- |
| [**TaskFlow**](examples/taskflow/) | A task tracker: tasks with a due date, a dashboard of open, done and overdue tasks. | `fullstack` + `records` (`tasks`, Postgres) |
| [**Spendly**](examples/spendly/) | An expense tracker: expenses by category, this month's total and a per-category breakdown. | `fullstack` + `records` (`expenses`, Postgres) |

Both are generated from scratch by [`scripts/showcase.sh`](scripts/showcase.sh), and
[`examples/README.md`](examples/README.md) lists every file written by hand. More templates are
planned.

## Quick start

Needs Node.js 20.19+, pnpm 10 and Git. Docker for Compose, and Flutter 3.44+ for the mobile app.

```bash
git clone https://github.com/Misty-clouds/clouds-kit.git
cd clouds-kit
pnpm install
pnpm build
(cd packages/kit && npm link)            # puts clouds-kit on your PATH
clouds-kit kit list                      # every starter, capability and module
```

If npm can't write global packages, use
`alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"` from the clone instead.

`create <blueprint>` asks yes or no for each optional app (the capital letter is the default). In
scripts and CI, pass `--yes` or role flags such as `--web nextjs --mobile flutter`. To run a
fullstack project:

```bash
clouds-kit dev                           # API on :3000, web app on :3001

cp .env.example .env                     # or in containers: fill in the two secrets first
docker compose up --build
```

Use Chrome at `http://localhost:3001`. Under Compose the session cookie is `Secure`, which Chrome
accepts on localhost.

## Built to keep evolving

A template is copied once and then forgotten. CloudsKit keeps track of everything it wrote, so
your app can keep receiving features and fixes:

- **A lock file.** Every generated file is recorded in `.cloudskit/kit.lock.json` with its hash and
  owner. `clouds-kit doctor` reports drift.
- **Upgrades.** `clouds-kit kit upgrade <capability>` follows a declared upgrade path. Files you
  edited are never overwritten: the new version lands next to them as `.kit-new`.
- **Transactions.** Every change is journaled. If something fails halfway, nothing is left
  behind, and `clouds-kit kit recover` restores an interrupted operation.
- **Contracts.** Each capability has a versioned wire contract (`auth.http/v1`, `records.http/v1`,
  `documents.http/v1`) with JSON fixtures that the NestJS, Next.js and Dart code are all tested
  against.
- **Your rules stay yours.** No design system is imposed, tenancy is never guessed, and secrets
  never get default values.

## Built with Kiro

CloudsKit is developed with [Kiro](https://kiro.dev), and every project it generates is ready
for Kiro.

**In this repository**

- [`.kiro/specs/`](.kiro/specs/) holds features built spec-first, each as requirements (user
  stories with EARS acceptance criteria), a design and a task plan with every task ticked off:
  - [`records-flutter`](.kiro/specs/records-flutter/): the Flutter client for `records`
  - [`showcase-apps`](.kiro/specs/showcase-apps/): the TaskFlow and Spendly templates
- [`.kiro/steering/`](.kiro/steering/) holds CloudsKit's own rules: the boundaries every change
  respects, how releases work and how a change is verified.
- [`.kiro/hooks/`](.kiro/hooks/) enforces them as the agent works: a changed building block must
  get a version bump and a fresh release, engine edits are typechecked and tested, and docs keep
  honest status labels.

**In every `fullstack` project**, CloudsKit writes Kiro steering and hooks for that project; see
[Made for AI coding agents](#made-for-ai-coding-agents).

## Building blocks

| Kind | Available | Status |
| --- | --- | --- |
| Starters | `nestjs-api` (NestJS 11), `nextjs-web` (Next.js 16), `flutter-app` (Material 3) | Works |
| Capabilities | `auth`, `records`, `documents`, each for NestJS, Next.js and Flutter | Works |
| Blueprints | `auth-app` (auth shell), `fullstack` (auth shell + Postgres, Docker, Kiro), `documents-app` | Works |
| Templates | TaskFlow, Spendly in [`examples/`](examples/) | Works |
| Agent skills | `clouds-kit`, `documents-integration`, `nestjs-capability`, via `clouds-kit skills install` | Works |
| CI and infrastructure presets | GitHub Actions and deploy configuration from versioned presets | Draft: schema only, no command yet |

`auth` keeps users in a development store for now. Before deploying, replace it with a
database-backed `UserStore` in the app-owned `auth.providers.ts`.

## Commands

| Command | Does |
| --- | --- |
| `create <starter> <dir>` | A single blank app, with its profile and lock. |
| `create <blueprint> <name>` | A whole project in one transaction: role flags (`--backend\|--web\|--mobile <framework\|none>`) or `--yes`, `--set [app:]path=value`, `--dry-run`. |
| `kit add <capability\|module>` | Plans and applies a feature (`--target <app>`, `--set option=value`, `--dry-run`). A capability resolves to the target app's framework. |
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
starters/<id>/           blank single-app starters
capabilities/<id>/       features: wire contract and fixtures, runtime packages, NestJS/Next.js/Flutter modules
blueprints/<id>/         shells: multi-app project compositions
examples/                templates: TaskFlow and Spendly, generated by scripts/showcase.sh
skills/<name>/           portable agent skills
releases/, catalog/      immutable released artifacts and their index
scripts/                 showcase.sh and the pilot*.sh end-to-end proofs
.kiro/                   specs, steering and hooks for developing CloudsKit
```

## Contributing

Start with [AGENTS.md](AGENTS.md), which has the rules and the definition of done, and
[CONTRIBUTING.md](CONTRIBUTING.md), which covers what to version and which checks to run.
New capabilities are the most useful contribution: each one makes every CloudsKit app able to do
something new.

## License

[MIT](LICENSE)
