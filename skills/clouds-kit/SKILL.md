---
name: clouds-kit
description: Select, install, customize and verify Clouds Kit starters, blueprints and capability modules in any application. Use before adding a reusable capability (documents, invoices, bookings, payments, notifications, auth), creating a new app from a starter, or creating a multi-app project from a blueprint.
version: 0.3.0
frameworks: [any]
model_task: coding
kind: coding
---

# Clouds Kit

The toolkit supplies proven functionality; the application keeps its own design, branding,
business rules and boundaries. Never trade an application rule for toolkit convenience.

## Before anything

1. Read the target application's instruction files (`AGENTS.md`, `CLAUDE.md`, and every path in
   `.cloudstech/profile.json` → `instructions`). **They outrank this skill.**
2. Read `.cloudstech/profile.json`. If it is missing, run `clouds-kit profile init` and **show the
   inferred tenancy, persistence and design values to a human before installing anything.**
   Tenancy is an authorization decision — never guess it.
3. Run `clouds-kit doctor`. Resolve any error first (an unfinished operation → `clouds-kit kit recover`).
4. **Multi-app repository?** If `.cloudstech/project.json` exists at the root, read it: it names each
   app, its role and framework. Run `clouds-kit doctor` at the root to check every app and the
   project records together. Without one, `clouds-kit project init` proposes it from the apps it
   finds; show it to a human before relying on it.

## Creating a whole project (blueprints)

`clouds-kit kit list` shows released blueprints (today: `documents-app`). Use one only when the user
asked for a new multi-app project.

1. **Always pass every choice as a flag**: `--backend <fw> --web <fw|none> --mobile <fw|none>`, or
   `--yes` when the user asked for the defaults. Never pick frameworks or optional capabilities the
   user did not ask for, and never add CI or infrastructure presets on your own.
2. `clouds-kit create <blueprint> <name> … --dry-run` first, and show the plan: apps, modules,
   connections, environment, and files by ownership. Blockers (no client, an unsupported framework)
   are real. Change the selection; do not work around them.
3. Create it, then run `clouds-kit doctor --verify` at the project root. Pending installs are listed
   by `doctor`; `clouds-kit project install` re-runs them.
4. `clouds-kit dev` runs each app's own dev command with ports, API URLs and CORS wired. `example`
   files (starter screens) belong to the app: restyle them with its design skill, or delete them.

## Choosing an asset

- `clouds-kit kit list` — capabilities and their framework implementations.
- `clouds-kit kit info <module> [--target <app>]` — compatibility, options, files and ownership, migrations,
  environment, provenance; inside a project it also says whether *this* project is compatible.
- Install the implementation for the framework you are changing. `kit add <capability> --target <app>`
  picks it for you (a NestJS API gets `<capability>-nestjs`, a Next.js app `<capability>-next`, a
  Flutter app `<capability>-flutter`); "no implementation" means the toolkit has none for that
  framework — do not force another one. `<app>` is a name from `project.json` or the app directory.
- Each app has its own profile and lock. Without `project.json`, use `--cwd <app>` as before.

## Installing

1. `clouds-kit kit add <module|capability> [--target <app>] --dry-run` and read the whole plan: files, migrations, patches,
   dependencies, environment, warnings. Blockers are real incompatibilities — fix the project or
   pick another module; do not work around them.
2. Apply without `--dry-run`. A failed step rolls back automatically. In a project, the change and
   the project lock commit together under one journal at the project root.
3. Follow the printed next steps. They are not optional.

## Ownership — what you may edit

- `generated` files are toolkit-owned. Upgrades replace them. Prefer not to edit them; if you
  must, the next upgrade writes the new version beside yours as `*.kit-new` for a human to merge.
- `scaffold` files (scope, providers, transport) are project-owned from creation and are where
  the app's auth, persistence, audit log and API client are wired. Customize these.
- Migrations are immutable once written. Apply them with the app's own migration flow and run its
  post-migration step (e.g. type generation) — see `profile.persistence.afterMigration`.
- UI is never generated beyond optional examples. Build screens with the design skill named in
  `profile.design.skill` and the files in `profile.design.guidelines`. If it is null, follow the
  app's existing components; never import another app's design system.

## Done means verified

Run `clouds-kit doctor --verify` (in the app, or at the project root for every app). It runs the verification profiles recorded for the starter and
every installed module and writes `.cloudstech/verification.json`. Report failures with their
output. Then apply the application's own definition of done (its `AGENTS.md`).

See [references/manifest.md](references/manifest.md) for the files the toolkit writes.
