# AGENTS.md — how to work in CloudsKit

Rules for any agent or developer changing this repository. Read this first, then:

- [CONTRIBUTING.md](CONTRIBUTING.md) — how to add each kind of asset, what to version, which checks to run
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the authoritative design, with status labels
- [docs/adr/](docs/adr/README.md) — decisions to preserve or revisit on purpose
- [docs/ROADMAP.md](docs/ROADMAP.md) — milestones and acceptance criteria

Where this file and a prompt disagree, ask. Don't guess.

## 0. Know what is real

The docs label everything **Works**, **Draft**, **Proposed** or **Future**.

- Only **Works** commands exist: `create <starter|blueprint>`, `kit list|info|add|upgrade|recover`
  (with `--target <app>` and capability names), `skills list|install`, `profile init|show`,
  `project init|show|sync|install`, `dev`, `doctor`, `release`. Released capabilities:
  `documents` and `auth`. Released blueprints: `documents-app` (M3), `auth-app` (M4), `fullstack`, and `spendly` (fullstack +
  records + documents, with module options pinned in the blueprint, toolkit 0.5.3).
- `auth` 0.1 is single-tenant with a development user store. Organization membership and a
  database-backed user store are **not implemented**, and neither are CI presets, infrastructure
  presets, `app|ci|infra` commands, `create --ci/--infra`, or the `booking` capability. Never run them,
  tell a user they work, or write a skill that uses them. Agents always pass role flags or `--yes` to
  `create <blueprint>`.
- Releases were reset once, on 2026-12-03, when the project was renamed to CloudsKit. Every released
  version dates from that reset; from then on, T4 applies without exception.
- `schema-draft.ts` is a tested **draft** for CI and infrastructure presets (and the illustrative
  `v1alpha1` booking blueprint). No command may import it until M6/M7 move them into `schema.ts`.
  Blueprints moved to `schema.ts` as `v1` in M3; `compose.ts` is the live selection resolver.

## 1. Boundaries — do not cross

| # | Rule | Violation looks like |
| --- | --- | --- |
| T1 | **The toolkit never depends on an application.** | Importing a specific application's packages. A module that calls a specific application's API, database or control plane. |
| T2 | **Applications keep their own rules.** | A module that hard-codes tenancy, an audit schema, a response envelope, an API client or a design system. These come from the profile, or live in scaffold files the app owns. |
| T3 | **Headless by default.** | A module that ships screens or styling as required files. Screens are optional, unbranded `example` files the team owns. |
| T4 | **Released versions are immutable.** | Editing `releases/**` by hand. Changing a module, package, starter or skill without bumping its version (`release` refuses). |
| T5 | **TypeScript for the toolkit; Dart only inside Flutter templates.** | Python or shell logic in the engine. (`scripts/pilot*.sh` are proof harnesses, not product code.) |
| T6 | **Infrastructure *execution* belongs to separate deployment tooling** ([ADR-0008](docs/adr/0008-infrastructure-boundary.md)). | Deploy, SSH, provisioning, server agents or credentials in this repository. Requiring changes to the deployment tool's `deploy\|status\|logs\|stop` behavior. *(Generating config from a versioned infrastructure preset is allowed once M7 lands.)* |
| T7 | **Blueprints compose; they never contain functionality** ([ADR-0001](docs/adr/0001-asset-model.md)). | Booking or auth logic inside a blueprint, instead of a capability module. A blueprint that pins a range or an unreleased version. |
| T8 | **Generation is not activation** ([ADR-0007](docs/adr/0007-ci-presets.md)). | Calling the GitHub API, setting secrets, creating environments, or enabling deploys from the toolkit. A deploy job without an approval-gated environment. |
| T9 | **Secrets never get values.** | A secret with a default or dev value in a manifest, `.env.example`, workflow or example. |
| T10 | **Never infer tenancy or presets.** | Guessing `tenancy.mode` from keywords. Selecting a CI or infrastructure preset the user did not choose. Picking a module when several implement a capability for the same framework. |
| T11 | **Illustrative assets stay out of releases.** | Putting `docs/examples/*` content in `blueprints/`, `presets/`, `capabilities/` or `releases/`, or releasing anything whose status is `illustrative` or `planned`. |

## 2. Changing an asset

1. **Domain logic and contracts** go in the capability's runtime package
   (`capabilities/<id>/packages/*`) when they are framework-free and stable. Framework wiring goes in
   a module's `files/`.
2. **A wire-contract change** updates `contract/fixtures/*.json`, the Zod schemas and the Dart models
   in the same change, and the contract id if it is breaking.
3. **Bump the version of everything you changed** (table in [CONTRIBUTING.md](CONTRIBUTING.md#what-to-version)).
   Declare upgrade paths. Never edit a released migration template; add a new migration id.
4. **Ownership.** `generated` files are replaced by upgrades. Anything an app must customize belongs
   in a `scaffold` file.
5. **Designs for unimplemented kinds.** Change `schema-draft.ts`, `docs/examples/`,
   `docs/MANIFESTS.md` and an ADR together.

## 3. Definition of done

```bash
pnpm typecheck && pnpm test                                    # engine scenarios, draft schemas, capability tests
DOCUMENTS_TEST_DATABASE_URL=postgres://…/disposable pnpm --filter @cloudskit/documents-core test
pnpm release && pnpm release:check                             # immutable artifacts + catalog
scripts/pilot.sh "$(mktemp -d)"                                # fresh-app proof through the CLI
scripts/pilot-project.sh "$(mktemp -d)"                        # multi-app proof (engine changes)
scripts/pilot-blueprint.sh "$(mktemp -d)"                      # blueprint proof (engine, starter or blueprint changes)
```

- **A module change** must also be proven in an existing application (`scripts/pilot-existing.sh`),
  with the result recorded in `docs/VERIFICATION.md`.
- **A docs-only change** needs working relative links, accurate status labels, and
  `pnpm --filter @cloudskit/clouds-kit test` if examples changed.

Report failures with their output. Never describe unverified work as done. Never commit, create a
remote, push, tag for distribution or publish without the owner's explicit authorization.
