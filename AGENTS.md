# AGENTS.md — how to work in the Cloudstech toolkit

Rules for any agent or developer changing this repository. Depth: `docs/ARCHITECTURE.md`.

## 1. Boundaries — do not cross

| # | Rule | Violation looks like |
| --- | --- | --- |
| T1 | **The toolkit never depends on an application.** | Importing `@chq/*` or `@lymb/*`; a module that calls CHQ's API, database or control plane. |
| T2 | **Applications keep their own rules.** | A module that hard-codes tenancy, an audit schema, a response envelope, an API client or a design system. These come from the project profile or from scaffold files the app owns. |
| T3 | **Headless by default.** | A module that ships screens or styling as required files. UI examples, if any, are optional and use no brand. |
| T4 | **Released versions are immutable.** | Editing `releases/**` by hand; changing a module/package/starter/skill without bumping its version (`release` refuses). |
| T5 | **TypeScript for the toolkit; Dart only inside Flutter templates.** | Python or shell logic in the engine. (`scripts/pilot*.sh` are proof harnesses, not product code.) |
| T6 | **Infrastructure belongs to CHQ.** | Deployment, server agents or provisioning in this repository. |

## 2. Changing a capability

1. Domain logic and contracts go in the capability's runtime package (`capabilities/<id>/packages/*`)
   when they are framework-free and stable. Framework wiring goes in a module's `files/`.
2. A wire-contract change updates `contract/fixtures/*.json`, the Zod schemas, the Dart models,
   and the contract id if it is breaking — in the same change.
3. Bump the version of everything you changed. If a module can be upgraded from an older
   version, declare it in `upgrades` and add any new migration as a **new** migration id —
   never edit a released migration template.
4. `generated` files are replaced by upgrades; anything an app must customize (auth scope,
   persistence wiring, API client, audit) belongs in a `scaffold` file.

## 3. Definition of done

```bash
pnpm typecheck && pnpm test                                    # engine scenarios + capability tests
DOCUMENTS_TEST_DATABASE_URL=postgres://…/disposable pnpm --filter @cloudstech/documents-core test
pnpm release && node packages/kit/dist/clouds-kit.cjs release --check
scripts/pilot.sh "$(mktemp -d)"                                # fresh-app proof through the CLI
```

For a module change, also prove it in an existing application (see
`scripts/pilot-existing-chq.sh`) and record the result in `docs/VERIFICATION.md`.
Report failures with their output; never describe unverified work as done.
