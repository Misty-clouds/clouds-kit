# ADR-0013 — Blueprint engine (M3 implementation)

Status: Accepted · 2026-11-21 · implements [ADR-0003](0003-pinned-composition.md),
[ADR-0004](0004-command-design.md) (create, prompts, dev), parts 1 and 4 of
[ADR-0006](0006-multi-app-transactions.md), and `example` ownership from
[ADR-0005](0005-ownership-extensions.md)

## Context
M3 turned the draft blueprint into `cloudstech.blueprint/v1` and built `create <blueprint> <name>`.
It is proven with `documents-app`. Building it settled choices the earlier ADRs left open, and it
changed one of them: ADR-0006 said starters are planned "in memory".

## Decision
1. **Plan in a staging directory, not in memory.** The whole project is built in a scratch directory
   with the ordinary engine: starters rendered, every module planned with `planInstall` and applied
   there with installs and failpoints off, examples and root files rendered. Blockers from every app
   are collected before the target is touched. Only a clean build is copied into the target, under
   one project-root journal, with `project.lock.json` written last. *This refines ADR-0006 part 1.* An
   in-memory planner would have meant a second implementation of `planInstall` over a virtual file
   system. The staging build reuses the engine that pilots A–H, P1–P6 and S1–S4 prove. `--dry-run`
   is the same build, discarded.
2. **The journal records the directories it creates**, and whether it created the root. Rollback and
   `kit recover` remove them again when they are empty. So a failed or crashed `create` leaves no
   directory behind, and a pre-existing empty directory is left exactly as it was.
3. **Choices.** `--backend|--web|--mobile <framework|none>` select apps, and `--with/--without`
   toggle optional capabilities. Without a TTY, every app needs a flag unless `--yes` is given.
   Optional capabilities take the blueprint default unless prompted. Presets are never implied, and
   a blueprint that declares presets cannot be released until M6/M7 build them.
   `--set path=value` sets a profile value in every app. `--set <app>:path=value` sets it in one.
   The final profile owns an app's port, so `devPort` in `project.json` follows `server.port`.
4. **Release pins are checked against what is released.** That means existing artifacts plus what
   the same run releases. The blueprint and every choice must be `pilot`, `stable` or `deprecated`.
   Pinned starters and modules must exist at exactly that version, with the choice's framework and
   the declared capability. Every template must exist, and blueprint ids may not collide with
   starter or module ids. The catalog becomes `cloudstech.catalog/v2` (adds `blueprints`); v1 is
   still read.
5. **Examples are recorded at the project level.** `example` files are listed in
   `project.lock.json → files` with their source blueprint. They are app-owned, never upgraded, and
   never reported as drift. App locks stay unchanged.
6. **`contracts/contracts.json` is generated and kept current.** It is derived from the app locks
   (provider, consumers, pinned implementation per app). `refreshProjectLock` rewrites it when it is
   unedited, and `doctor` warns when it is edited or stale. `doctor --verify` at the root runs
   **contract-compatibility**: every app implementing a contract must pin a module that declares
   that exact contract id, so the provider and consumers share the major.
7. **Installs run after commit**, per app (`npm|pnpm install`, `flutter pub get`). A failure or
   `--no-install` is recorded in `project.lock.json → pending`, which `doctor` reports.
   `clouds-kit project install` re-runs pending steps (`--all` for every app) and clears what
   succeeds.
8. **`clouds-kit dev` runs each app's own `dev` script**, with wiring derived from `project.json` and
   the app profiles. Servers get `PORT`, clients get their API base variable or `--dart-define`, and
   a backend gets the browser clients' origins in its CORS variable. Flutter starts only with
   `--only <app>`, because it needs a device; otherwise its command is printed. `create --dev` runs it
   after a successful create with no pending installs. `nestjs-api` 0.3.0 adds a dependency-free
   `dev` script (`tsc --watch` plus `node --watch`, reading `.env`).

## Consequences
- **No root package workspace.** Each TypeScript app installs on its own (npm by default). The
  ARCHITECTURE sketch of a root `package.json` and `pnpm-workspace.yaml` is deferred. A workspace
  changes where dependencies and vendored packages resolve for every module, so it needs its own
  proof.
- Apps are processed in role order (backend, web, mobile). Released manifests sort their keys, so
  file order alone would not give that.
- `create` refuses a target inside an existing Clouds Kit project or app. Adding apps to a project is
  `app add` (proposed).
- Blueprint `environment` values are documented in `.env.example`. `dev` wires connections, but not
  arbitrary blueprint variables.

## Alternatives considered
- **A virtual file system for planning.** Rejected for M3: it duplicates the planner and would
  diverge from what pilots prove.
- **Creating apps one by one with per-app journals.** Rejected in ADR-0006: a failure in the third
  app would leave two.
- **Starting Flutter in `dev` by default.** Rejected: it needs a chosen device and blocks on it.
