# Clouds Kit (`clouds-kit`)

A reusable development toolkit for Cloudstech applications. It creates applications from versioned
starters, installs features (capability modules) into new or existing apps, and records exactly what
it wrote so changes can be previewed, repeated, upgraded and recovered. Apps adopt it **without**
taking on another app's database, API, control plane, design or business rules.

The direction is complete multi-app projects:

- a booking app with a NestJS API, a Next.js site and a Flutter app, already connected, tested and
  runnable
- CI and deployment configuration that fits the project's composition

Frameworks: NestJS, Express, Next.js, React, Flutter, and React Native.

## Status — what works and what is planned

Toolkit 0.5.0 (pilot). Public on GitHub; not published to npm, so run it from a clone as below.

| | Today | Planned (see [ROADMAP](docs/ROADMAP.md)) |
| --- | --- | --- |
| Starters | **Works:** `nestjs-api` (NestJS 11), `nextjs-web` (Next.js 16), `flutter-app` (native Flutter, Material 3 app shell) | Express, React, React Native (M8) |
| Capabilities | **Works:** `documents` and `auth` (email/password; cookie sessions for browsers, bearer for native) for NestJS, Next.js and Flutter | Database-backed users and organizations for `auth` (M4), `booking` (M5), `haptics` and `notifications` (M8) |
| Install into existing apps | **Works:** `kit add <module\|capability> [--target <app>]` with preview, transactions, recovery, upgrades | More capabilities (M4, M5, M8) |
| Multi-app repositories | **Works:** `project init\|show\|sync\|install`, `project.json` + `project.lock.json`, root `doctor --verify` and `kit recover` (M1, M3) | `app add` |
| Multi-app projects (blueprints) | **Works:** `create <blueprint> <name>` with role flags, `--yes`, TTY prompts, `--dry-run`, one transaction, `contracts/contracts.json`, contract compatibility, `clouds-kit dev` (M3). Released: `documents-app`, `auth-app` (API + signed-in web app + Flutter app shell). | booking blueprint and Lamat (M5); [booking design](docs/examples/booking.blueprint.json) is illustrative |
| GitHub Actions presets | **Draft:** schema and example | `ci add` / `create --ci` (M6) |
| Infrastructure presets | **Draft:** schema and example targeting CHQ's `clouds deploy` | `infra add` / `create --infra` (M7) |
| Agent skills | **Works:** `clouds-kit`, `documents-integration`, `nestjs-capability` | Blueprint and preset skills when those ship |

Labels used across the docs: **Works** (implemented and proven), **Draft** (tested schema or function,
no command uses it), **Proposed** (designed interface, not built), **Future** (direction only).

## Quick start (works today)

Needs Node.js 20.19+, pnpm 10 and Git. Every code block below can be pasted into a shell as-is.

**1. Build and install the CLI** (once, from the clone):

```bash
pnpm install
pnpm build
(cd packages/kit && npm link)
clouds-kit kit list
```

`npm link` puts `clouds-kit` on your PATH in every terminal, pointing at this clone, so a later
`git pull && pnpm build` updates it. Remove it with `npm unlink -g @cloudstech/clouds-kit`. If your npm
cannot write global packages (an `EACCES` error), use an alias in each terminal instead:
`alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"`, run from the clone.

`kit list` shows the capabilities, their framework modules, the starters and the agent skills.

**2. Create a signed-in project and add a feature to it** (the `auth-app` blueprint: a NestJS API, a
Next.js app behind sign-in and a Flutter app shell):

```bash
clouds-kit create auth-app acme --yes
cd acme
clouds-kit dev
```

`dev` starts the API and the web app with ports, the API URL and CORS wired. Open
http://localhost:3001 and create an account. Then, **in a second terminal** in `acme`, add the documents feature to the API and
its example screen to the web app:

```bash
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web --set page=example
clouds-kit doctor --verify
```

The API restarts by itself, and `/documents` appears in the app, already behind sign-in. File uploads
need S3-compatible storage settings, so until those are set the page says storage is not configured.
`doctor --verify` type-checks, tests and builds every app and checks their contracts are compatible.

**One app from a starter**, then a feature into it:

```bash
clouds-kit create nestjs-api ../my-api --pm npm
cd ../my-api
clouds-kit kit info documents-nestjs
clouds-kit kit add documents-nestjs --dry-run
clouds-kit kit add documents-nestjs
clouds-kit skills install
clouds-kit doctor --verify
```

The starters are `nestjs-api`, `nextjs-web` and `flutter-app`; `--set server.port=4000` and similar
change profile values. `kit info` shows compatibility, options, files, environment variables and
provenance; `--dry-run` prints the full plan and writes nothing. `skills install` copies
framework-matched agent skills into `.agents/skills`, and `doctor --verify` records its result in
`.cloudstech/verification.json`.

**In an existing app**, run `clouds-kit profile init --set tenancy.mode=single|organization …` first.
Review the profile, then `kit add`.

**Other blueprint options**: `documents-app` takes role flags (`--backend nestjs --web nextjs --mobile
flutter`, or `--web none` to leave a role out), and `--dry-run` prints the whole multi-app plan:

```bash
clouds-kit create documents-app docsy --yes --dry-run
clouds-kit create documents-app docsy --backend nestjs --web nextjs --mobile flutter
```

On a terminal, missing choices are prompted. Without one (CI, agents), pass every role flag or `--yes`.

**In a multi-app repository** (works since M1). Tenancy is never guessed, so set it once per app;
`project init` then discovers the apps by framework and writes `.cloudstech/project.json`. A
capability resolves to each target app's framework module (`documents-nestjs`, `documents-next`):

```bash
clouds-kit profile init --cwd apps/web --set tenancy.mode=single
clouds-kit project init
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web
clouds-kit doctor --verify
```

Each app keeps its own profile and lock. Changes to an app listed in `project.json` commit together
with `project.lock.json` under one journal at the root. With CHQ's CLI installed,
`clouds create|kit|skills|profile|project|doctor|dev` forward to `clouds-kit`.

| Command (works) | Does |
| --- | --- |
| `create <starter> <dir>` | Writes a versioned starter, its profile and lock, and installs dependencies. |
| `create <blueprint> <name>` | A whole project in one transaction: `--backend\|--web\|--mobile <framework\|none>` or `--yes`, `--with/--without`, `--set [app:]path=value`, `--no-examples`, `--dry-run`, `--json`, `--dev`. Installs run after commit. |
| `dev [--only a,b] [--print]` | At a project root: each app's own dev command with `PORT`, API base URLs and CORS origins wired. Flutter only with `--only`. |
| `kit list` / `kit info <id>` | Discovery. `info` also says whether *this* project is compatible. |
| `kit add <module\|capability>[@range]` | Plans and applies an installation (`--target <app>`, `--module`, `--dry-run`, `--set option=value`, `--no-install`, `--json`). A capability resolves to the target app's framework module. |
| `kit upgrade <module\|capability> [--to range]` | Upgrades along a declared path. Edited files get `.kit-new`. |
| `kit recover` | Restores every file touched by an interrupted operation (at a project root: the root and every app). |
| `skills list` / `skills install [names] [--dir]` | Portable agent skills, recorded in the lock. (`--target` here is deprecated.) |
| `profile init` / `profile show` | The app profile modules are generated from. Tenancy is never guessed. |
| `project init` / `show` / `sync` / `install` | Multi-app records: discover apps (or `--app name=path`), show them, re-derive the project lock (and `contracts/contracts.json`), re-run pending installs (`--all` for every app). |
| `doctor [--verify]` | Integrity checks. `--verify` runs the recorded verification profiles. At a project root, every app plus the project records. |
| `release [--check]` | Maintainers: build immutable artifacts and the catalog (`--check` for CI). |

Catalog source: `--catalog <dir | git+url#ref>` or `CLOUDS_KIT_CATALOG`. Defaults to this checkout.

## Intended workflows (proposed — the engine works since M3; these assets do not exist yet)

```bash
clouds create booking lamat
clouds create booking lamat --backend nestjs --web nextjs --mobile flutter
clouds create booking lamat --backend express --web react --mobile react-native --ci github-actions-standard
clouds kit add haptics --target apps/mobile
```

The booking blueprint is M5; Express, React and React Native are M8 and the CI preset is M6. `kit add`
already works (M1), but `haptics` does not exist yet.

The design is in [docs/ARCHITECTURE.md §4–5](docs/ARCHITECTURE.md#4-commands), including the
generated project layout, connections and environment, recovery across apps, and how to add an app
or capability later. Why it looks this way: [ADR-0004](docs/adr/0004-command-design.md).

## Repository layout

```text
packages/kit/                      clouds-kit CLI and engine (manifests, plan, journal, lock, release, verify)
  src/schema.ts                    v1 formats used by every command (blueprint/v1 since M3)
  src/workspace.ts                 project level: discovery, --target, project lock, journals, root doctor
  src/compose.ts                   blueprint selection rules (resolveComposition)
  src/blueprint.ts                 create <blueprint>: staging build, one-journal apply, installs after commit
  src/contracts.ts                 contracts/contracts.json and the contract-compatibility check
  src/dev.ts                       clouds-kit dev: each app's dev command, wired
  src/schema-draft.ts              DRAFT v1alpha1 formats: CI and infrastructure presets (+ illustrative booking blueprint)
capabilities/<id>/                 capability.json, contract fixtures, runtime packages, framework modules
starters/<id>/                     starter.json + files/
blueprints/<id>/                   blueprint.json + files/ (root templates and app-owned examples)
skills/<name>/                     portable agent skills (SKILL.md, references/, agents/)
releases/                          immutable released artifacts + SHA256SUMS
catalog/catalog.json               generated index of every released version
scripts/pilot*.sh                  reproducible pilot proofs (fresh app, existing CHQ, multi-app project, starters, blueprints)
docs/                              architecture, manifests, ADRs, roadmap, verification, examples/
```

## Contributing

1. [AGENTS.md](AGENTS.md) — rules and definition of done (agents and humans)
2. [CONTRIBUTING.md](CONTRIBUTING.md) — what to version, which checks to run, and how to add a
   framework, capability, starter, skill, blueprint or preset
3. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the design.
   [docs/MANIFESTS.md](docs/MANIFESTS.md) — formats.
   [docs/adr/](docs/adr/README.md) — decisions.
4. [docs/ROADMAP.md](docs/ROADMAP.md) — the next milestone and its acceptance criteria.
   [docs/VERIFICATION.md](docs/VERIFICATION.md) — what has been proven.
