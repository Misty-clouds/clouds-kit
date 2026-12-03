# CloudsKit — architecture

This is the authoritative description of what CloudsKit is, what works today, and the direction
it is being built in. Related documents:

- [MANIFESTS.md](MANIFESTS.md) — file formats, current and proposed
- [adr/](adr/README.md) — individual decisions and their reasoning
- [ROADMAP.md](ROADMAP.md) — milestones and acceptance criteria
- [VERIFICATION.md](VERIFICATION.md) — what has been proven, with which commands

**Status labels.** Every section, command and asset carries one of these:

| Label | Meaning |
| --- | --- |
| **Works** | Implemented, tested, and proven by `scripts/pilot*.sh` or the engine tests. |
| **Draft** | A schema or pure function exists in source and is tested, but no command uses it yet. |
| **Proposed** | A designed interface with no implementation. It may change before it is built. |
| **Future** | Intended direction. Not yet designed in detail. |

Last reviewed November 19, 2026 against CloudsKit `eb82e30`.

---

## 1. Purpose

CloudsKit is a reusable development toolkit for applications built by any team. It is built to do three
things:

1. **Create complete applications** — a backend, web and/or mobile app with shared contracts, working
   features, configuration examples, tests and starter screens. *(Proposed: blueprints.)*
2. **Install individual features into existing applications** — a capability resolved to the right
   framework implementation, previewed, applied transactionally and recorded. *(Works for documents.)*
3. **Assemble CI and infrastructure configuration** that fits the project's actual composition.
   *(Proposed: CI and infrastructure presets.)*

Supported or planned frameworks: NestJS, Express, Next.js, React, Flutter, and React Native.

### Principles (unchanged from the pilot)

- **The toolkit never depends on an application** (not the apps it was extracted from, nor any client). Applications depend on
  released toolkit artifacts.
- **Applications keep their own rules** — tenancy, persistence, API client, audit, design. These come
  from the project profile or live in scaffold files the app owns.
- **Headless by default.** Reusable functionality is separate from presentation. Screens are optional,
  unbranded examples the team owns.
- **Released versions are immutable**, and every installation is recorded with checksums.
- **Generate, don't execute, consequential operations.** The toolkit writes files. Provisioning,
  deployment, secrets and external services stay with the tools and people that own them.

---

## 2. Asset model

| Concept | Responsibility | Source in this repo | Released as | Status |
| --- | --- | --- | --- | --- |
| **Framework starter** | A runnable foundation for one application. | `starters/<id>/` | `releases/starters/<id>/<v>.json` | **Works** (`nestjs-api`, `nextjs-web`, `flutter-app`) |
| **Capability** | Reusable functionality, its contract and fixtures, and optionally a framework-free runtime package. | `capabilities/<id>/` | catalog entry + `releases/packages/*.tgz` | **Works** (`documents`) |
| **Framework integration** | The module that wires a capability into one framework. | `capabilities/<id>/modules/<module>/` | `releases/modules/<id>/<v>.json` | **Works** (NestJS, Next.js, Flutter) |
| **Application blueprint** | A versioned composition of starters, capabilities, connections and optional example screens. | `blueprints/<id>/` *(future dir)* | `releases/blueprints/…` | **Draft** schema; [example](examples/booking.blueprint.json) |
| **Project profile** | One app's selected framework, tenancy, persistence, paths, design guidance and conventions. | in the app: `.cloudskit/profile.json` | — | **Works** |
| **Project manifest** *(new record, not an asset kind)* | A multi-app project's apps, roles, connections and selected presets. | in the project: `.cloudskit/project.json` | — | **Works** (`v1`, M1; [ADR-0002](adr/0002-project-records.md)) |
| **CI preset** | Versioned GitHub Actions configuration for the selected applications. | `presets/ci/<id>/` *(future dir)* | `releases/presets/ci/…` | **Draft** schema; [example](examples/github-actions-standard.ci-preset.json) |
| **Infrastructure preset** | Versioned deployment configuration for a separate deployment tool to execute. | `presets/infra/<id>/` *(future dir)* | `releases/presets/infra/…` | **Draft** schema; [example](examples/compose-host.infra-preset.json) |
| **Agent skill** | Instructions for choosing, assembling, extending and verifying these assets. | `skills/<name>/` | `releases/skills/<name>/<v>.json` | **Works** |

How they relate:

```text
blueprint ──pins──▶ starter@x.y.z           (one per selected app)
          ──pins──▶ module@x.y.z            (capability × framework, per app)
          ──lists─▶ compatible CI / infra presets   (selection stays explicit)
          ──owns──▶ connections, environment, example screens, cross-app verification

module ──implements──▶ capability contract (e.g. documents/v1) ──fixtures──▶ TS + Dart tests
       ──vendors────▶ capability runtime package (@cloudskit/<capability>-core)

project.json ──records intent──▶ project.lock.json ──points to──▶ apps/*/.cloudskit/kit.lock.json
```

Starters and modules stay independently useful. `create nestjs-api` and `kit add documents-nestjs`
keep working without a blueprint. A blueprint never contains reusable functionality. It only selects
and connects released assets, and adds composition files and optional example screens
([ADR-0001](adr/0001-asset-model.md)).

---

## 3. Can the current engine support this? (assessment)

| Area | Today (source) | Supports the target? | Required extension |
| --- | --- | --- | --- |
| Framework ids | `frameworkIds` already lists all six frameworks. Detection covers `@nestjs/core`, `express`, `next`, `react`, `react-native`, and `flutter`. | Yes. | **Done (M1):** `primaryFramework` picks the most specific (Next.js over React, NestJS over Express, React Native over React). A `-react` module in a Next.js app still needs `--module`. |
| Module manifest (`cloudskit.module/v1`) | Framework range, requires, options, files, patches, migrations, `contracts: string[]`. | Mostly. | `contracts` should say whether a module **provides** or **consumes** a contract (module/v2), so cross-app compatibility can be checked. New patch kinds for other frameworks: Express router registration, Next.js provider wiring, Flutter `main.dart` provider scope. |
| Starter manifest | One framework, profile defaults, verification. | Yes, per app. | **Done (M2):** starters render with the final profile, so `server.port`, `server.corsOriginsEnv`, `web.apiBaseEnv` and `flutter.apiBaseDefine` set at `create` reach the code. `nestjs-api` 0.2.0 adds typed env config and CORS. |
| Catalog (`cloudskit.catalog/v2`) | Capabilities, modules, starters, skills, packages, blueprints. | Presets still missing. | **Done (M3):** catalog/v2 adds `blueprints` (v1 is still read). Ids are unique across starters, modules and blueprints, because `create` takes either. `ciPresets` and `infraPresets` come with M6/M7. |
| Release | Scans `capabilities/`, `starters/`, `blueprints/`, `skills/`. | Presets still missing. | **Done (M3):** blueprints are released only when they and every choice are `pilot`/`stable`, and every pin exists at exactly that version with the right framework and capability ([ADR-0013](adr/0013-blueprint-engine.md)). `presets/` comes with M6/M7. |
| Profile (`cloudskit.profile/v1`) | Per app: tenancy, persistence, paths, web transport, Flutter, design, instructions. | Per app, yes. | **Done (M2):** `server.port`, `server.corsOriginsEnv` and `flutter.apiBaseDefine` (optional; older profiles stay valid). |
| Lock (`cloudskit.lock/v1`) | Per app: starter, modules, files, migrations, skills. | Per app, yes. | Unchanged. **Done (M1):** the project lock sits beside it ([ADR-0002](adr/0002-project-records.md)). **Done (M3):** `example` files are recorded in the project lock, not the app lock ([ADR-0005](adr/0005-ownership-extensions.md), [ADR-0013](adr/0013-blueprint-engine.md)). |
| Journal | Per root. Records original bytes before the first write. Supports rollback and `kit recover`. | Yes. All app paths are inside the project root. | **Done (M1):** changes to apps listed in `project.json` run under **one** journal at the project root, and every command checks both levels ([ADR-0006](adr/0006-multi-app-transactions.md), [ADR-0012](adr/0012-project-aware-app-commands.md)). **Done (M3):** blueprint creation copies a staged build under the same root journal, which now also records and removes the directories it creates. |
| CLI | `create <starter\|blueprint>`; `kit add <module\|capability> --target <app>`; `project init\|show\|sync\|install`; `dev`; `--cwd`; `skills install --dir`. | Yes for blueprints. `app add`, `ci`, `infra` not yet. | **Done (M1):** `--target`, capability resolution, `skills install --dir`. **Done (M3):** blueprint `create`, prompts, `dev`, `project install`. |
| Verification | `node-typescript`, `flutter`; at a project root, `contract-compatibility`. | Per app, plus contracts. | **Done (M3):** `contract-compatibility` in root `doctor --verify`. `integration-smoke` and a `react-native` profile remain. |

The project manifest, lock and blueprint are `v1` in [`packages/kit/src/schema.ts`](../packages/kit/src/schema.ts).
The project-level engine is [`packages/kit/src/workspace.ts`](../packages/kit/src/workspace.ts) (M1),
and the blueprint engine is [`packages/kit/src/blueprint.ts`](../packages/kit/src/blueprint.ts) with
the selection rules in [`packages/kit/src/compose.ts`](../packages/kit/src/compose.ts) (M3). The CI and
infrastructure preset drafts live in [`packages/kit/src/schema-draft.ts`](../packages/kit/src/schema-draft.ts),
tested by `schema-draft.test.ts` against the [examples](examples/README.md). No command uses them yet.

---

## 4. Commands

### Works today

```bash
clouds-kit create <starter> <dir> [--set path=value]… [--pm pnpm|npm] [--no-install]
clouds-kit create <blueprint> <name> [--backend|--web|--mobile <fw|none>]… [--yes] [--with|--without <cap>]…
           [--set [app:]path=value]… [--no-examples] [--dry-run] [--json] [--dev]       # M3
clouds-kit dev [--only app,app] [--print]                           # M3, at a project root
clouds-kit kit list | info <id> | recover
clouds-kit kit add <module|capability>[@range] [--target <app>] [--module <id>] [--dry-run]
clouds-kit kit upgrade <module|capability> [--target <app>] [--to <range>]
clouds-kit skills list | install [names] [--dir <skills dir>]       # --target here is deprecated
clouds-kit profile init | show
clouds-kit project init [--name n] [--app name=path]… | show | sync | install [--all]   # M1; install M3
clouds-kit doctor [--verify]                                         # at a project root: every app + project records
clouds-kit release [--check]
# Global: --cwd <dir>, --catalog <dir | git+url#ref>
# --target <app>: a name from .cloudskit/project.json, or an app directory
```

Other tools may wrap the CLI: a wrapper forwards `create|kit|skills|profile|project|doctor|dev` to
`clouds-kit` and keeps its own deploy commands (D2).

### Designed ([ADR-0004](adr/0004-command-design.md)) — blueprint `create`, prompts and `dev` work since M3; the rest is proposed

```bash
# Blueprints — same verb as starters; ids share one namespace.
clouds-kit create booking bookly                                  # TTY: prompts per app, defaults preselected
clouds-kit create booking bookly --yes                            # accept blueprint defaults, no prompts
clouds-kit create booking bookly --backend nestjs --web nextjs --mobile flutter
clouds-kit create booking bookly --backend nestjs --web none --mobile flutter
clouds-kit create booking bookly --backend express --web react --mobile react-native
clouds-kit create booking bookly … --with notifications --without haptics --ci github-actions-standard --infra compose-host
clouds-kit create booking bookly … --dry-run                      # full multi-app plan, writes nothing
clouds-kit create booking bookly … --dev                          # start dev processes after a successful create

# Features into existing apps — the mechanism works since M1 (documents); these capabilities do not exist yet.
clouds-kit kit add haptics --target apps/mobile
clouds-kit kit add booking --target api

# Project-level
clouds-kit app add web --framework nextjs                        # add an app the blueprint allows
clouds-kit ci add github-actions-standard [--dry-run]
clouds-kit infra add compose-host [--dry-run]
clouds-kit dev [--only api,web]                                  # run each app's own dev command, with env wired
```

Rules the proposal fixes:

- **Prompts are a convenience, never a requirement.** Prompts appear only on an interactive
  terminal. Without a TTY (CI, orchestrators, coding agents), a missing choice is an error that lists the flags,
  unless `--yes` accepts the blueprint defaults. Agents must always pass explicit flags.
- `--backend/--web/--mobile` select the blueprint's app for that **role**. In `v1alpha1` a blueprint
  has at most one app per role. `none` omits an optional app.
- **Presets are never implied.** No `--ci` means no workflows, and no `--infra` means no deployment
  files. The blueprint lists compatible presets, but choosing one is always explicit.
- **Capability resolution** *(works, M1)*: `kit add <x>` first matches a module id, then a
  capability id. A capability resolves to the module whose framework matches the target app's
  framework. If none matches, that is a blocker. If several match, `--module` is required *(a TTY
  prompt is proposed for M3)*.
- **`--target`** *(works, M1)* names an app by its `project.json` name or by path. Without
  `project.json`, it is a path. At a project root, omitting it is an error that lists the apps.
- **`--dev`** runs only after the file transaction and dependency installs succeed. `clouds-kit dev`
  starts each app's own dev command. It never replaces the app's tooling.

---

## 5. Composition flow (works since M3, [ADR-0013](adr/0013-blueprint-engine.md))

`create <blueprint> <name>` runs these steps. Steps 1–3 write nothing.

1. **Resolve.** Load the blueprint at an exact version from the catalog. Apply selections
   (`resolveComposition`): choose a framework per app, decide capabilities, evaluate cross-app
   assertions, list the pinned starters, modules and presets. Optional capabilities whose roles are all
   absent are **skipped with a note** (haptics without a mobile app). An explicit `--with` for such a
   capability is a blocker.
2. **Plan.** The whole project is built in a scratch **staging directory** with the ordinary engine:
   each app's starter rendered with its final profile, every module planned with `planInstall` and
   applied there (no installs), examples and root files rendered, `contracts/contracts.json` and the
   project records derived. **All blockers from all apps are collected before the target is
   touched** ([ADR-0013](adr/0013-blueprint-engine.md) replaced "in memory" with staging, so the
   planner is the one every pilot proves).
3. **Preview.** Print the whole plan grouped by app, including environment variables, connections and
   files by ownership (`--dry-run` stops here; `--json` for tools).
4. **Apply.** One journal at the project root covers every file in every app
   ([ADR-0006](adr/0006-multi-app-transactions.md)): apps in role order, root files, `project.json`,
   `contracts/contracts.json`, and `project.lock.json` last. Any failure rolls back everything,
   including the directories created. A killed process leaves the journal for `kit recover`.
5. **Post-commit steps.** Dependency installs per app (`npm install`, or `--pm pnpm`; `flutter pub
   get`). These are not transactional. A failure, or `--no-install`, is recorded in `project.lock.json`
   → `pending`; `doctor` reports it and `clouds-kit project install` re-runs and clears it.
6. **Verify.** `doctor --verify` runs every app's profiles, then `contract-compatibility`.

### Generated layout

Directories exist only for selected apps and presets:

```text
bookly/
  apps/
    api/            NestJS or Express    (.cloudskit/profile.json + kit.lock.json)
    web/            Next.js or React     (only if --web ≠ none)
    mobile/         Flutter or React Native (only if --mobile ≠ none)
  contracts/        contracts.json: contract ids, provider and consumers, pinned implementations
  .cloudskit/      project.json (team) + project.lock.json (toolkit)
  .github/workflows/  only with --ci
  infra/ + deploy.yaml  only with --infra
  package.json, pnpm-workspace.yaml   workspace for the TypeScript apps — deferred (M3 installs each app on its own)
  README.md         how to configure, run, test, and add apps or capabilities (scaffold)
```

**Flutter stays native.** A Flutter app is not a pnpm workspace member and keeps its own `pubspec`,
toolchain, analyzer and tests. Coordination goes through `project.json`, `clouds-kit dev`, and CI jobs
that call `flutter` directly. React Native apps are workspace members.

### Connections, configuration and secrets

- A **connection** (`web → api`, contract `booking/v1`, auth `cookie`) is wired from profiles. The
  client's API base variable name comes from its profile (`web.apiBaseEnv`, proposed
  `flutter.apiBaseDefine`). Its development value is the backend's `devUrl`
  (`http://localhost:<devPort>`). The backend's CORS origins get the browser clients' dev URLs.
- **API routes** belong to modules. A blueprint only chooses a mount prefix through module options,
  so the same contract serves every client.
- **Environment.** Every variable a blueprint, module or preset needs is written to that app's
  `.env.example` with its description. Secrets are listed by name only and never get a value, even in
  development (enforced by the draft schema). The developer supplies them through `.env` (gitignored)
  locally, and through the infrastructure tooling's server env file or GitHub secrets elsewhere.
- **Authentication integration.** Each connection declares an auth style. Browser clients use
  `cookie`, native clients use `bearer`, matching the model proven in existing production apps. The `auth` capability supplies
  both sides. Until it exists, modules use their scaffold scope file (as documents does today), and
  the app wires identity.
- **Shared contract versions.** A contract's shapes ship once, in the capability's runtime package
  (TypeScript) and its Flutter module (Dart). Both are proven by the same fixtures. `contracts/contracts.json`
  records which app provides each contract and which apps consume it, and `doctor` checks that they
  pin the same contract major. App-specific API additions are team-owned files in `contracts/`
  ([ADR-0010](adr/0010-contracts.md)).

### After creation

- **Add an app:** `clouds-kit app add mobile --framework flutter` *(proposed)* runs steps 1–6 for one
  app. It uses the blueprint version recorded in `project.lock.json`, adds the app's capabilities and
  connections, and extends the selected CI preset's per-app workflow.
- **Add a capability:** `clouds-kit kit add notifications --target api` and then `--target mobile`,
  or `clouds-kit kit add notifications --all` *(proposed)* for every app whose role it supports, in
  one journal.
- **Detecting an existing integration:**
  1. The app's `kit.lock.json` lists the module, so the command is a no-op or an upgrade (works today).
  2. A foreign file at a target path is a blocker (works today).
  3. *(Proposed)* A module may declare `detect` markers (an import, a route prefix, a table) that
     mean "this app already implements the capability its own way". A match is a blocker that names
     the marker. This is what refused documents in an existing app's API during the pilot, generalized.

---

## 6. Ownership

Every file the toolkit writes has exactly one owner, recorded with its hash.

| Ownership | Owner after write | Upgrades | Status |
| --- | --- | --- | --- |
| `generated` | toolkit | Replaced if unedited. If edited, the new version is written beside it as `<file>.kit-new` and recorded as a conflict. | **Works** |
| `scaffold` | application | Never touched. Use it for auth scope, persistence, transport, Dockerfiles, root README. | **Works** |
| `migration` | application (immutable) | Never rewritten. New schema changes arrive as new migration ids. | **Works** |
| `starter` | application | Starters are a one-time copy and are never upgraded. | **Works** |
| `example` | application | Never touched, never reported as drift, and safe to delete. Use it for starter screens. | **Proposed** ([ADR-0005](adr/0005-ownership-extensions.md)) |

Root-level files are recorded in `project.lock.json` and follow the same rules:

- **Workflows** are whole `generated` files named `.github/workflows/clouds-*.yml`. The toolkit never
  edits a workflow it did not create. Team changes go in options, or in team-owned workflows beside
  them. An edited generated workflow gets a `.kit-new` on upgrade, like any other file.
- **Infrastructure files.** `deploy.yaml`, the Compose file and `server.env.example` are `generated`.
  Dockerfiles are `scaffold`, because teams tune them.

---

## 7. Records: where reproducibility lives

| File | Scope | Owner | Holds | Status |
| --- | --- | --- | --- | --- |
| `<app>/.cloudskit/profile.json` | app | team | Tenancy, persistence, paths, transports, design, instructions, verification overrides. | **Works** |
| `<app>/.cloudskit/kit.lock.json` | app | toolkit | Starter, module versions and artifact checksums, vendored package checksums, options, every file's hash and ownership, migrations, patches, conflicts, skills. | **Works** |
| `<app>/.cloudskit/verification.json` | app | toolkit | Last `doctor --verify`: commands, exit codes, output tails. | **Works** |
| `.cloudskit/project.json` | project | team | Name, blueprint ref, apps (role, path, framework, dev port), capabilities, connections, selected presets. | **Works** (`v1`, M1; blueprint and presets stay `null` until M3/M6/M7) |
| `.cloudskit/project.lock.json` | project | toolkit | Toolkit version; catalog source, ref and checksum; blueprint, starter and preset versions with artifact checksums; contract map; root-level file records; pending post-commit steps. | **Works** (`v1`, M1: apps, starters and contract map; the rest arrives with M3/M6/M7) |
| `.cloudskit/journal.json` (+ `journal/`) | app or project | toolkit | Exists only during an operation, or after one was killed. | **Works** (app, and project root since M1) |

Module versions are recorded **once**, in the app lock. The project lock points to each app lock
instead of copying it. A change to an app listed in `project.json`, whether reached with `--target` or
`--cwd`, runs under the project-root journal and refreshes the project lock in the same transaction
([ADR-0012](adr/0012-project-aware-app-commands.md)). `doctor` at the project root checks every app
against `project.json`, runs each app's own doctor (and verification with `--verify`), and reports a
stale project lock. `project sync` rewrites it.

---

## 8. Installation guarantees

| Guarantee | How | Status |
| --- | --- | --- |
| **Preview** | `--dry-run` prints the full plan, including blockers, and writes nothing. `--json` gives the same plan to tools and orchestrators. | **Works** for `kit add/upgrade`; **Proposed** for `create <blueprint>`, `ci add`, `infra add` |
| **Repeat execution** | Re-running an applied plan is a no-op. A deleted generated file is restored. Edits are kept. | **Works** |
| **Edited-file detection** | The lock stores each rendered file's hash. `doctor` flags edited generated files, missing files, vendored checksum drift and unresolved `.kit-new` files. | **Works** |
| **Interrupted operations** | The journal saves original bytes before the first write. A failure rolls back automatically. A killed process leaves the journal, every later command refuses to run, and `kit recover` restores. | **Works** (per app) |
| **Multi-app recovery** | One journal at the project root covers every app (all paths are inside it). `kit recover` at the root restores the whole composition. Commands in an app also refuse while a project-root journal exists. Post-commit installs are recorded as `pending` and are safe to re-run. | **Proposed** ([ADR-0006](adr/0006-multi-app-transactions.md)) |

---

## 9. Versioning, immutability and upgrades

**What gets a version:** every module, starter, skill, runtime package, blueprint and preset, each
independently, with exact semver. The CLI has its own version (`packages/kit`). Contract ids carry a
major (`documents/v1`).

**Immutability** (D3, T4). A released artifact's bytes never change. `release` refuses to overwrite
an artifact, and `release --check` fails CI when source differs from a released version. To fix a
released asset, release a new version. An artifact that was never published from a hosted remote,
and whose full source exists, may be deleted and regenerated before its first publication. This was
done once, for the rename (§16).

**Breaking changes:**

| Change | Version bump | Also required |
| --- | --- | --- |
| Wire contract (shape, semantics, error codes) | Contract major (`booking/v2`) and a major bump of the runtime package and every module | Updated fixtures, Zod and Dart models in the same change. Blueprints that pin it get a new major. |
| Module file layout, options, or migrations | Module minor (0.x) or major (≥1) | An `upgrades` entry from each supported version. New migrations get new ids. |
| Blueprint composition (apps, defaults, pinned versions) | Blueprint minor; major if a project created from it can't upgrade by re-planning | Upgrade notes. |
| Preset files, permissions, or secret names | Preset minor; major if it adds a secret, write permission or environment | Activation notes, because humans must act. |

**Upgrade paths.** Only declared paths are allowed (`upgrades: [{from, notes}]` in modules, works).
Blueprints and presets get the same field. Upgrading a project to a newer blueprint *(proposed)* means
re-planning every app against the new pinned versions as module upgrades. Each app's upgrade is
journaled, and conflicts become `.kit-new` files.

**Manual conflict resolution.** The toolkit never merges text. An edited generated file gets a
`<file>.kit-new`, the lock records the conflict, and `doctor` errors until a human merges the change,
deletes the `.kit-new` file, and re-runs `doctor`. This is proven in pilot stage F.

---

## 10. CI presets (proposed)

A CI preset ([schema](../packages/kit/src/schema-draft.ts), [example](examples/github-actions-standard.ci-preset.json)) declares:

- **Supported stacks** (`supports`: role × framework). Jobs are generated only for apps that exist,
  per app, with path filters, so `apps/web` changes don't run Flutter. Examples:
  - a TypeScript job: install, typecheck, non-mutating lint, test
  - Next.js and React builds
  - Flutter `pub get`, `analyze`, `test`
  - container builds (only when an infrastructure preset is selected)
- **Triggers:** pull requests, pushes to named branches, manual dispatch.
- **Permissions:** workflow default is least privilege (`contents: read`). Any `write` scope, at
  workflow or job level, needs a written justification in `permissionNotes`. The schema enforces this.
- **Secret and variable names** with the jobs that use them. Values never appear.
- **Generated-file ownership.** Whole files named `clouds-*.yml`, `generated`, recorded in
  `project.lock.json`.
- **Job kinds:**
  - `check` and `build`
  - `release-prep`: builds and stores artifacts, such as a container image pushed to the registry.
    It changes no running environment.
  - `deploy`: changes an environment. It must name an approval-gated GitHub environment (schema-enforced).

**Existing workflows.** The toolkit never edits workflows it did not write, and it never writes over
a foreign file (that is a blocker). If other workflows exist, the preview lists them and warns about
possible duplicate checks. Upgrades follow §9 (`.kit-new` for edited files).

**Generation vs activation** ([ADR-0007](adr/0007-ci-presets.md)). `ci add` writes files.
**Activation is a separate, human operation.** That means:

- creating environments and required reviewers
- adding secrets
- protecting branches
- granting registry access

The preset lists these steps under `activation`, and the CLI prints them. The toolkit never calls the
GitHub API, and deploy workflows are manual (`workflow_dispatch`) and environment-gated. This keeps production
deploys and credential changes behind a human.

---

## 11. Infrastructure presets (proposed)

### The deployment tooling a preset targets

The example preset targets a separate, Compose-based deployment tool (`deploy-cli` in the
illustrative example), inspected during the pilot. It consists of:

| Piece | What it does |
| --- | --- |
| Deploy CLI | `deploy [--only]`, `status`, `logs`, `stop`. Validates `deploy.yaml` (`project`, optional `watch.branch`, `compose.file`, `env.file` → `/etc/apps/<file>.env`, `services{hostname, health}`). Requires every routed service to join the external `apps-edge` network and publish **no** ports. Waits for the Docker healthcheck. Upserts a reverse-proxy (Caddy) route per service. Reports the deployment to the operator's control plane. |
| Server agent | Typed deploy, rollback and redeploy executor plus metrics on each managed server. Runs as `deploy`. |
| Bootstrap | Hardens the host, installs Docker, Caddy and the agent, and registers with a single-use install token. |
| Mobile releases | Builds and uploads store drafts. Never submits them for review. |

### Boundary ([ADR-0008](adr/0008-infrastructure-boundary.md))

**CloudsKit generates deployment configuration from a versioned preset. A separate deployment
tool provisions and deploys.** The toolkit contains no deploy, SSH, provisioning, or server-agent
code. The deployment tool's `deploy|status|logs|stop` behavior is never changed, and a preset targets
its existing input contract. If a preset needs something the tool doesn't do, that is listed
under `executor.missingFeatures` and becomes work in the deployment tool. The toolkit never works around it.

An infrastructure preset must provide:

| Field | Purpose |
| --- | --- |
| `executor` | The tool (`deploy-cli` in the example), the input contract, the commands, and any `missingFeatures`. |
| `arrangement` | A named deployment arrangement (`single-host-shared-edge`). New arrangements, such as a separate database host or managed Postgres, are new presets. |
| `supports` | Role × framework → `container` (deployed), `store` (mobile: built by a release pipeline, never deployed here), or `unsupported`. |
| `files` | `deploy.yaml`, the Compose file, per-app Dockerfiles (`scaffold`), `server.env.example`, README. |
| `environment` | The server env file location and the variables per role, with secret flags. |
| `health` | Health path, interval and retries per role. These become Compose healthchecks, which the deployment tool waits on. |
| `migrations` | Strategy: `predeploy-job`, `app-start`, `manual`, or `none`. The deployment tool has no pre-deploy step today, so the example uses `app-start` and lists `predeploy-job` as a missing executor feature. |
| `storage` | Named volumes, their mount and whether they need backup. |
| `network` | The external network, and `publishPorts: false` (schema-enforced, matching the deployment tool). |
| `verify` | Local (`docker compose config` plus the deployment tool's rules), CI (image builds), and server (deploy reports healthy) steps. |
| `activation` | Human steps: server bootstrap, DNS, writing the server env file, first deploy. |

**Client independence.** A client app's runtime configuration, credentials and data stay in its own
Compose project, its own env file on its server, and its own volumes and buckets. Nothing generated
references the deployment tool's own database, API or credentials. The deploy CLI reports deployment
*metadata* to its operator's control plane. A team without that control plane can still run the
generated Compose file with `docker compose`.

**Selection is explicit** (`--infra <preset>`). No default. As the deployment tooling evolves, new
arrangements arrive as new presets or preset majors, and existing projects keep their recorded
version.

---

## 12. Orchestrator integration and storage domains

An external agent orchestrator can coordinate toolkit work, show results and keep execution history.
CloudsKit must work the same way directly on a developer's computer. An orchestrator never becomes a
dependency of a generated app.

**Proven in a pilot** (uncommitted work in a private orchestrator, recorded in
[VERIFICATION.md](VERIFICATION.md)):

- A wrapper CLI forwards `create|kit|skills|profile|doctor` to `clouds-kit`.
- Delegations accept a `target` app. Its `.cloudskit/profile.json` chooses the design skill and the
  verification profile (`pnpm-workspace-package` or `flutter-app`).
- Every delegation writes `changes.patch` and `manifest.json` (base commit, skill hashes, toolkit
  asset versions, verification) to a delegation artifact directory before its worktree is removed.
  - The default directory is under `/tmp`, which is **not durable**.

**Orchestrator integration requirement — durable coding artifacts** (work in the orchestrator; see
[ROADMAP.md](ROADMAP.md) C1 and [ADR-0009](adr/0009-storage-domains.md)):

1. Write `changes.patch` and `manifest.json` to a **persistent local volume** mounted at the
   delegation artifact directory.
2. Compute SHA-256 for both files and upload them to a **private** bucket used only for orchestrator
   coding artifacts. Use a key such as `delegations/<run-id>/<delegation-id>/{changes.patch,manifest.json}`
   and least-privilege, write-only credentials.
3. **Verify** the upload: read back the size and checksum.
4. Record each file's local path, remote key, checksum and verification time on the delegation
   record. That is a migration in the orchestrator.
5. On upload failure, **keep the local files** and mark the delegation `upload_pending`. A retry
   re-uploads from the local files. Local files are deleted only after a verified upload, and under a
   stated retention policy.

**Three separate storage domains** must never share buckets or credentials:

| Domain | Owner | Where | Credentials |
| --- | --- | --- | --- |
| Application uploads (e.g. the documents capability) | each client app | the app's own S3/R2 bucket | the app's runtime env |
| Toolkit release distribution | CloudsKit | git: `releases/` + tags on the toolkit remote (no remote yet). A binary artifact store only if ever justified (D3). | toolkit maintainers |
| Orchestrator coding artifacts (patches + manifests) | the orchestrator | persistent volume, then a private bucket | orchestrator, write-only |

Any public bucket an orchestrator uses to distribute its own agent and installer binaries is its
own infrastructure distribution. It is not any of these three.

---

## 13. Pilot decisions (D1–D8, still in force)

- **D1 — Separate repository.** `clouds-kit`, versioned independently. Tools that use it have no
  build-time dependency on it; the boundary is a process boundary (wrapper → `clouds-kit`).
- **D2 — Two binaries, one command tree.** `clouds-kit` owns
  `create | kit | skills | profile | doctor | release` (and the proposed `project | app | ci | infra | dev`).
  A wrapper CLI with its own deploy commands keeps them byte-for-byte and forwards the rest.
- **D3 — Git-backed catalog and immutable artifacts, no registry service.** `releases/` holds versioned
  JSON artifacts and npm tarballs, each checksummed in `catalog/catalog.json` and `releases/SHA256SUMS`.
  A team pins a catalog with `git+https://…#<tag>`.
- **D4 — Ownership is per file** (§6).
- **D5 — The project profile is explicit.** Tenancy is never inferred.
- **D6 — Headless capabilities, shared contracts.** One Zod contract per capability, and one fixture
  set proven by TypeScript and Dart tests. Clients take an app-supplied transport.
- **D7 — Transactions and recovery** (§8).
- **D8 — Skills are portable and profile-driven.**

New decisions are in [adr/](adr/README.md) (ADR-0001 onward).

## 14. Pilot source review (November 18, 2026)

| Brief said | Source shows | Consequence |
| --- | --- | --- |
| The deployment CLI supports deploy/status/logs/stop | Confirmed. It depends on its operator's API client and reports to that control plane. | It cannot be the client-facing toolkit CLI, so it forwards toolkit commands instead. |
| The orchestrator's executor auto-loads one fixed design skill | Confirmed | Now selected from the target's profile. |
| Executor keeps no artifact | Confirmed | Verification profiles and patch/manifest artifacts added. |
| Documents exist in two existing production apps | Different protocols. The second app's two-phase protocol is stronger. | The pilot uses the two-phase protocol with the first app's filename handling. |
| Flutter documents exist | They do not. | The Dart client is written to the contract and proven with fixtures. |
| Booking exists somewhere (this task) | **No booking code in any of the applications reviewed.** | Booking will be the first capability written in the toolkit rather than extracted. It needs a reference consumer (Bookly, a sample app) and stronger verification ([ROADMAP](ROADMAP.md) M5). |
| Inferring tenancy | Unsafe | `profile init` refuses to guess. |

## 15. Installation semantics (works)

`kit add` / `kit upgrade` compute a plan, then apply it transactionally. File actions:

- `create`
- `adopt` (an identical file is already present)
- `update` (unedited generated file)
- `unchanged`
- `restore` (a generated file was deleted)
- `keep-edited` (a repair keeps edits)
- `keep-scaffold`
- `conflict` (an edited file on upgrade; the new version goes to `<file>.kit-new`)
- `remove`
- `keep-removed`

A foreign file at a target path blocks a fresh install. Supported versions and module formats:
[MANIFESTS.md](MANIFESTS.md).

## 16. Known limitations

- No hosted remote, published packages or signed artifacts. D3 needs a tag on a hosted remote, and
  creating one needs separate authorization.
- Three starters (`nestjs-api`, `nextjs-web`, `flutter-app`), one capability (`documents`) and one
  blueprint (`documents-app`). Express, React and React Native integrations, the booking blueprint and
  presets are not built. Artifacts are text-only,
  so `flutter-app` ships without platform runners; `flutter create --platforms=… .` adds them and keeps
  the starter's files. Profiles using `server` or `flutter.apiBaseDefine` need toolkit ≥0.3.0 to read.
- Blueprints (M3): no root package workspace (each TypeScript app installs on its own);
  `create` refuses a target inside an existing project, and there is no `app add` yet. `dev` wires
  connections, not arbitrary blueprint `environment` values. `nestjs-api`'s dev loop restarts once at
  startup (the first `tsc --watch` pass re-emits). The documents API answers 401 until
  `documents.scope.ts` is connected to real authentication (M4).
- Documents: no versioning or supersede flow, folders, previews, or server-side virus scanning. The
  generic table uses `owner_key text`.
- The NestJS module assumes CommonJS output. Patching handles `@Module({ imports: [...] })` only;
  anything else becomes a printed manual step.
- Upgrades never merge text.
- Project level (M1): `kit add` has no interactive prompt. Ambiguity fails and lists the choices
  (blueprint `create` prompts on a TTY since M3). Until
  modules declare provides/consumes (ADR-0010), the contract map treats the first backend app as the
  provider. `project init` looks at most three directories deep.
- `node-typescript` verification runs the app's `lint` script if present. Some apps' lint scripts use `--fix`,
  so use `verification.commands` to avoid mutating checks.
- In the piloted orchestrator, verification profiles run only inside its own worktree. Delegating to a
  separate client repository needs a repository-selection design. Durable artifact storage is the C1
  requirement above.
- **Naming.** The project is **CloudsKit** (repository and binary `clouds-kit`). The `@cloudskit/*`
  npm scope and the `.cloudskit/` folder stay, because they are the project's namespace. Released module
  versions still have "CloudsKit toolkit" in generated-file headers, because they are immutable. Each
  module's next version carries the new name.
