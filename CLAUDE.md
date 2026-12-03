# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md (imported above) holds the binding rules: the boundaries T1–T11, which commands really
exist, and the definition of done. Don't restate it here; follow it. [CONTRIBUTING.md](CONTRIBUTING.md)
says what to version and which checks each kind of change needs. `.kiro/steering/` holds Kiro-specific
copies of the same rules. Where they differ, AGENTS.md and the code win.

## Commands

Requires Node ≥20.19 and pnpm 10. Flutter 3.44+ is needed for Flutter pilots, and Docker/Postgres for the
persistence tests.

```bash
pnpm install && pnpm build                 # builds the CLI to packages/kit/dist/clouds-kit.cjs (esbuild bundle)
node packages/kit/dist/clouds-kit.cjs …    # run the CLI (README aliases this as `clouds-kit`)

pnpm typecheck && pnpm test                # every workspace package
pnpm --filter @cloudstech/clouds-kit test  # engine only (tsx --test src/*.test.ts)
pnpm --filter @cloudstech/documents-core test

# single test file
cd packages/kit && pnpm exec tsx --test src/install.test.ts
# --test-name-pattern exists, but tests inside a file build on each other in order (add → upgrade …),
# so filtering usually breaks them. Run the whole file.

pnpm release && pnpm release:check         # rebuild releases/ + catalog; --check fails if source ≠ released
```

There is no linter. Tests use `node:test` with `node:assert` through `tsx`.

## Architecture: how source becomes an installed file

1. **Source assets** live in `starters/<id>/`, `capabilities/<id>/modules/<module>/`
   (`module.json` + `files/`), `capabilities/<id>/packages/*` (runtime npm packages),
   `blueprints/<id>/` and `skills/<name>/`.
2. **`release`** (`release.ts`) packs each asset version into an immutable, checksummed artifact
   under `releases/` and indexes it in `catalog/catalog.json`.
3. **The CLI reads only the catalog and `releases/`, never source directories.** `catalog.ts`
   resolves the catalog from `--catalog`, then `CLOUDS_KIT_CATALOG`, then the checkout the built CLI
   lives in, and verifies each artifact's checksum. **After editing an asset you must bump its version
   and run `pnpm release` before the CLI or the pilot scripts see the change.**
4. **Install engine** (`install.ts`): `planInstall` → `describePlan` (`--dry-run`) → `applyInstall`.
   It renders templates (`template.ts`) from the app's profile, applies narrow idempotent patches and
   records everything in a journal so that `kit recover` can restore files.
5. **Records in each app** (`project.ts`, all under `.cloudstech/`): `profile.json` (app
   conventions, with tenancy set explicitly), `kit.lock.json` (what was written, with hashes and
   ownership `generated` / `scaffold` / `example`), `journal.json` plus `journal/<id>/` backups, and
   `verification.json` (from `doctor --verify`, profiles in `verify.ts`). `inspectProject` in
   `project.ts` detects the framework and package manager.
6. **Project level** (`workspace.ts`): a root `.cloudstech/project.json` and `project.lock.json`
   list the apps. `--target` resolves to one app, and a capability resolves to that app's framework
   module. Changes to several apps commit under one root journal.
7. **Blueprints**: `compose.ts` (`resolveComposition`) turns role flags into pinned starters and
   modules. `blueprint.ts` builds everything in staging, applies it in one transaction and runs
   package installs after commit. `contracts.ts` writes `contracts/contracts.json` and checks that
   clients and servers use compatible contracts. `dev.ts` wires ports, API URLs and CORS for
   `clouds-kit dev`.
8. **CLI surface**: `cli.ts` parses arguments and dispatches to `commands.ts`. A command exists only
   if `cli.ts` defines it.

Formats: `schema.ts` holds the live Zod v1 schemas. `schema-draft.ts` holds v1alpha1 CI and
infrastructure presets and is test-only (AGENTS §0).

Engine tests (`install.test.ts`, `workspace.test.ts`, `blueprint.test.ts`, `starters.test.ts`) build a
synthetic catalog and apps in a temporary directory and call `release` and the engine functions
directly. They don't run package managers. The `scripts/pilot*.sh` scripts are the end-to-end
proofs with real installs. Record their results in `docs/VERIFICATION.md`.
