# Contributing to CloudsKit

Start with [AGENTS.md](AGENTS.md), which has the rules every change must follow, humans included.
This guide covers *how*: setup, what to version, which checks to run, and how to add each kind of
asset. Design and reasoning are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and
[docs/adr/](docs/adr/README.md).

## Setup

```bash
pnpm install && pnpm build
alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"
```

Requirements: Node ≥20.19 and pnpm 10. Some checks also need:
- Flutter 3.44+ for Flutter modules
- Docker for the Postgres-backed core tests and the existing-app pilot

## Where requirements live

Each requirement has one home. Link to it rather than restating it.

| Topic | Authoritative location |
| --- | --- |
| Rules and definition of done | [AGENTS.md](AGENTS.md) |
| Asset model, flows, ownership, versioning, presets, deployment boundary | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| File formats | Zod: `packages/kit/src/schema.ts` (works, including the project manifest and lock), `schema-draft.ts` (draft); summary in [docs/MANIFESTS.md](docs/MANIFESTS.md) |
| Why a decision was made | [docs/adr/](docs/adr/README.md) |
| What comes next, and when it counts as done | [docs/ROADMAP.md](docs/ROADMAP.md) |
| What has been proven | [docs/VERIFICATION.md](docs/VERIFICATION.md) |

## What to version

Every released asset has its own exact semver. `release` refuses to overwrite a released version, and
`release --check` fails when source differs from one.

| You changed | Bump | Also |
| --- | --- | --- |
| A module's `module.json` or `files/` | That module | Add `upgrades: [{from, notes}]` for each version that can upgrade. Never edit a released migration template; add a new migration id. |
| A capability runtime package (`capabilities/<id>/packages/*`) | That package, then every module that should ship it | Modules pin exact package versions. |
| A wire contract | Contract major (`<capability>/v2`), the package, and every module (major) | Fixtures, Zod and Dart models in the same change ([ADR-0010](docs/adr/0010-contracts.md)). |
| A starter | That starter | Existing apps are unaffected, because starters are a one-time copy. |
| A skill (any file in its folder, including `agents/`) | `version:` in `SKILL.md` | |
| A blueprint (`blueprint.json` or `files/`) | That blueprint | Pins must be released at exactly that version, and every choice `pilot` or `stable`; `release` checks both ([ADR-0003](docs/adr/0003-pinned-composition.md)). A new module or starter reaches new projects through a new blueprint version. |
| A preset *(when implemented)* | That preset | Preset majors when adding secrets, write permissions or environments. |
| The engine (`packages/kit/src`) | `packages/kit` version (`package.json` and the `KIT_VERSION` define) when behavior changes | Scenario tests in `install.test.ts`. |
| Only docs, or `docs/examples/` | Nothing | Keep the status labels accurate. |

## Checks

Always run these:

```bash
pnpm typecheck && pnpm test          # engine and project scenarios, draft schemas/examples, capability tests
pnpm release:check                   # catalog and released artifacts match source
```

Then, by change type:

| Change | Also run |
| --- | --- |
| Engine, module, starter or skill | `pnpm release` (creates the new versions), then `scripts/pilot.sh "$(mktemp -d)"` |
| Starter | `pnpm release`, then `scripts/pilot-starters.sh "$(mktemp -d)"` (and `scripts/pilot.sh` for `nestjs-api`) |
| Project level (`workspace.ts`, `--target`, journals) | `scripts/pilot-project.sh "$(mktemp -d)"` (NestJS + Next.js + Flutter; needs Flutter) |
| Blueprint engine, a blueprint, or a starter or module a blueprint pins | `pnpm release`, then `scripts/pilot-blueprint.sh "$(mktemp -d)"` (every flag combination verified, rollback, crash recovery, release refusal, `dev`; needs Flutter and free ports 4310–4311) |
| Runtime package with persistence | `DOCUMENTS_TEST_DATABASE_URL=postgres://…/disposable pnpm --filter @cloudskit/documents-core test` (use a disposable database) |
| Module that existing apps use | `scripts/pilot-existing.sh <app checkout> <work dir> <database URL>` (a throwaway worktree of an existing app and a disposable Postgres database; see the script header) |
| Flutter module | `flutter analyze` (zero new issues) and `flutter test` in a pilot app |
| Draft schemas or `docs/examples/` | `pnpm --filter @cloudskit/clouds-kit test` covers `schema-draft.test.ts` |
| Docs | Relative links resolve. Commands shown as working actually exist in `packages/kit/src/cli.ts`. |

Record new proofs in [docs/VERIFICATION.md](docs/VERIFICATION.md), including failures and anything not
verified.

## Adding things

### A capability
1. `capabilities/<id>/capability.json` (`cloudskit.capability/v1`), with the contract id and status.
2. `contract/fixtures/*.json`: canonical request and response examples. Every implementing language
   tests against them.
3. Optional `packages/<id>-core`: framework-free domain logic, Zod contracts, and ports for
   persistence, storage, audit and scope. Never assume an application's implementation.
4. One module per framework (below).
5. If no production source exists to extract from, follow
   [ADR-0011](docs/adr/0011-authored-capabilities.md). It needs a reference consumer before `pilot`.

### A framework integration (module) for an existing capability
`capabilities/<id>/modules/<id>-<framework>/module.json` plus `files/`:
- Toolkit-owned wiring is `generated`.
- Anything an app customizes (scope or auth, persistence wiring, API transport, audit) is `scaffold`.
- Read app conventions from the profile, never by hard-coding them.
- Declare `verify`, `provenance`, and any `assertions`.
- Prove it with the shared fixtures, then in a fresh starter app and in an existing app.

### A new framework (e.g. Express, React, React Native)
1. Confirm it is in `frameworkIds` (`schema.ts`), and add detection in `inspectProject`
   (`project.ts`). The most specific framework must win (Next.js over React).
2. Add a verification profile in `verify.ts` if the existing ones don't fit (React Native needs one).
3. Add patch kinds in `install.ts` only when a narrow, idempotent edit is safe. Otherwise print a
   manual step.
4. Add a starter (below) and one module for an existing capability, with scenario tests.
5. Update the supported-versions table in [docs/MANIFESTS.md](docs/MANIFESTS.md).

### A starter
`starters/<id>/starter.json` plus `files/`. It must pass `clouds-kit doctor --verify` straight after
`create`. It must expose what blueprints configure (port, API base variable, CORS), and its profile
must set tenancy explicitly. Files and `nextSteps` are templates: use `{{app.name}}`, `{{app.dartName}}`,
`{{starter.version}}` and `{{profile.<path>}}` rather than hard-coding values a blueprint may change.
Dotfiles are stored without the dot and listed in `renames` (npm strips some dotfiles). Artifacts are
text-only, so binary assets (icons, platform runners) are not shipped. `starters.test.ts` renders
every released starter; `scripts/pilot-starters.sh` proves create → verify → `kit add` → verify.

### A skill
`skills/<name>/SKILL.md` with `name` (equal to the folder), `description`, `version`, `frameworks`,
plus `references/` and `agents/`. Skills carry no application's rules. They point agents at the
target's instructions and profile, and describe only commands that work.

### A blueprint
`blueprints/<id>/blueprint.json` (`cloudskit.blueprint/v1`, [MANIFESTS](docs/MANIFESTS.md)) plus `files/`.
A blueprint composes released assets and holds no functionality (AGENTS T7):
- One app per role. Each choice pins a released starter and one released module per capability, at
  exact versions. Profile overrides and `devPort` wire the apps; connections say which client calls
  which backend, over which contract and auth style.
- `files/` holds root templates (`README.md`, `gitignore`) and **example** files: unbranded,
  app-owned screens that must pass the app's verification (Flutter: `flutter analyze --fatal-infos`).
  Templates see `project`, `blueprint`, `apps.<name>.{present,path,framework,devUrl}`, and in examples
  `app` and the app's final `profile`.
- Prove every flag combination: extend `scripts/pilot-blueprint.sh` or add a stage for the new
  blueprint. `blueprint.test.ts` covers selection, release checks and the transaction.

### A CI preset or infrastructure preset *(not implemented yet)*
The asset kinds are designed ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §10, §11) with draft
schemas, but `release` can't publish them yet. Until their milestone (ROADMAP M6, M7):
- Change the design in `schema-draft.ts`, the examples, MANIFESTS.md and an ADR **together**.
- Keep examples in `docs/examples/`, marked `ILLUSTRATIVE` (including the booking blueprint design).
  Never put them in `blueprints/`, `presets/` or `releases/`.

## Documentation rules

- Label everything you describe: **Works**, **Draft**, **Proposed** or **Future**
  (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)). Never show a proposed command as if it runs.
- A decision a future contributor might undo gets an ADR. A changed decision gets a new ADR that
  supersedes the old one.
- Keep [README.md](README.md) short: purpose, status, quick start, and links.

## Commits and publication

Commit only reviewed, verified work. Creating a remote, pushing, tagging a release for distribution,
and publishing packages each need separate, explicit authorization from the repository owner.
