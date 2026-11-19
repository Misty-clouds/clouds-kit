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

Toolkit 0.2.0 (pilot). Local repository only, with no hosted remote or published registry yet.

| | Today | Planned (see [ROADMAP](docs/ROADMAP.md)) |
| --- | --- | --- |
| Starters | **Works:** `nestjs-api` | `nextjs-web`, `flutter-app` (M2); Express, React, React Native (M8) |
| Capabilities | **Works:** `documents` for NestJS, Next.js and Flutter | `auth` (M4), `booking` (M5), `haptics` and `notifications` (M8) |
| Install into existing apps | **Works:** `kit add <module\|capability> [--target <app>]` with preview, transactions, recovery, upgrades | More capabilities (M4, M5, M8) |
| Multi-app repositories | **Works:** `project init\|show\|sync`, `project.json` + `project.lock.json`, root `doctor --verify` and `kit recover` (M1) | Created from a blueprint (M3) |
| Multi-app projects (blueprints) | **Draft:** schema, resolver and [booking example](docs/examples/booking.blueprint.json) | `create <blueprint> <name>` (M3), booking blueprint and Lamat (M5) |
| GitHub Actions presets | **Draft:** schema and example | `ci add` / `create --ci` (M6) |
| Infrastructure presets | **Draft:** schema and example targeting CHQ's `clouds deploy` | `infra add` / `create --infra` (M7) |
| Agent skills | **Works:** `clouds-kit`, `documents-integration`, `nestjs-capability` | Blueprint and preset skills when those ship |

Labels used across the docs: **Works** (implemented and proven), **Draft** (tested schema or function,
no command uses it), **Proposed** (designed interface, not built), **Future** (direction only).

## Quick start (works today)

```bash
pnpm install && pnpm build          # builds the CLI → packages/kit/dist/clouds-kit.cjs
alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"

clouds-kit kit list                 # capabilities, implementations, starters, skills
clouds-kit create nestjs-api ../my-api --pm npm
cd ../my-api
clouds-kit kit info documents-nestjs          # compatibility, options, files, env, provenance
clouds-kit kit add documents-nestjs --dry-run # full plan, writes nothing
clouds-kit kit add documents-nestjs
clouds-kit skills install                     # framework-matched agent skills → .agents/skills
clouds-kit doctor --verify                    # integrity + typecheck/test/build → .cloudstech/verification.json
```

**In an existing app**, run `clouds-kit profile init --set tenancy.mode=single|organization …` first.
Review the profile, then `kit add`.

**In a multi-app repository** (works since M1):

```bash
clouds-kit profile init --cwd apps/web --set tenancy.mode=single   # once per app; tenancy is never guessed
clouds-kit project init                       # at the root: discovers apps by framework → .cloudstech/project.json
clouds-kit kit add documents --target api     # capability → that app's framework module (documents-nestjs)
clouds-kit kit add documents --target web     # → documents-next
clouds-kit doctor --verify                    # at the root: every app, plus the project records
```

Each app keeps its own profile and lock. Changes to an app listed in `project.json` commit together
with `project.lock.json` under one journal at the root. With CHQ's CLI installed,
`clouds create|kit|skills|profile|project|doctor` forward to `clouds-kit`.

| Command (works) | Does |
| --- | --- |
| `create <starter> <dir>` | Writes a versioned starter, its profile and lock, and installs dependencies. |
| `kit list` / `kit info <id>` | Discovery. `info` also says whether *this* project is compatible. |
| `kit add <module\|capability>[@range]` | Plans and applies an installation (`--target <app>`, `--module`, `--dry-run`, `--set option=value`, `--no-install`, `--json`). A capability resolves to the target app's framework module. |
| `kit upgrade <module\|capability> [--to range]` | Upgrades along a declared path. Edited files get `.kit-new`. |
| `kit recover` | Restores every file touched by an interrupted operation (at a project root: the root and every app). |
| `skills list` / `skills install [names] [--dir]` | Portable agent skills, recorded in the lock. (`--target` here is deprecated.) |
| `profile init` / `profile show` | The app profile modules are generated from. Tenancy is never guessed. |
| `project init` / `show` / `sync` | Multi-app records: discover apps (or `--app name=path`), show them, re-derive the project lock. |
| `doctor [--verify]` | Integrity checks. `--verify` runs the recorded verification profiles. At a project root, every app plus the project records. |
| `release [--check]` | Maintainers: build immutable artifacts and the catalog (`--check` for CI). |

Catalog source: `--catalog <dir | git+url#ref>` or `CLOUDS_KIT_CATALOG`. Defaults to this checkout.

## Intended workflows (proposed — not implemented)

```bash
clouds create booking lamat                                        # prompts on a terminal; --yes for defaults
clouds create booking lamat --backend nestjs --web nextjs --mobile flutter
clouds create booking lamat --backend express --web react --mobile react-native --ci github-actions-standard
clouds kit add haptics --target apps/mobile                        # the mechanism works (M1); haptics does not exist yet
```

The design is in [docs/ARCHITECTURE.md §4–5](docs/ARCHITECTURE.md#4-commands), including the
generated project layout, connections and environment, recovery across apps, and how to add an app
or capability later. Why it looks this way: [ADR-0004](docs/adr/0004-command-design.md).

## Repository layout

```text
packages/kit/                      clouds-kit CLI and engine (manifests, plan, journal, lock, release, verify)
  src/schema.ts                    v1 formats used by every command
  src/workspace.ts                 project level: discovery, --target, project lock, journals, root doctor
  src/schema-draft.ts              DRAFT v1alpha1 formats: blueprint, CI and infrastructure presets
  src/compose-draft.ts             DRAFT blueprint selection rules (no command uses it yet)
capabilities/<id>/                 capability.json, contract fixtures, runtime packages, framework modules
starters/<id>/                     starter.json + files/
skills/<name>/                     portable agent skills (SKILL.md, references/, agents/)
releases/                          immutable released artifacts + SHA256SUMS
catalog/catalog.json               generated index of every released version
scripts/pilot*.sh                  reproducible pilot proofs (fresh app, existing CHQ, multi-app project)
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
