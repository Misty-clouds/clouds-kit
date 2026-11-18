# Clouds Kit — architecture and decisions

Status: pilot, November 18, 2026. Reviewed against CHQ `70f3e50`, LYMB `37a9a08`, Suite `0a4068c`.

## 1. What the source review found (vs the original brief)

| Brief said | Source shows | Consequence |
| --- | --- | --- |
| `tools/clouds-cli` supports deploy/status/logs/stop | Confirmed (`@chq/clouds-cli`; depends on `@chq/sdk` and reports every deployment to CHQ) | The deploy CLI is coupled to CHQ's control plane, so it cannot be the client-facing toolkit CLI. CHQ forwards toolkit commands instead. |
| Executor auto-loads CHQ's design skill | Confirmed: `delegator.ts` resolves `chq-design-system` for every coding delegation | Now selected from the target's profile; CHQ's library remains the default. |
| Executor needs `r3-output/` + a pnpm gate | Confirmed: single `SANDBOX_COMMAND`, worktree deleted with no artifact kept | Verification profiles and durable artifacts added. |
| Registry snapshot excludes `agents/` | Confirmed: allowlist was `assets`, `references`, `scripts` | `agents/` added; affected skills get a new human version on next sync. |
| Documents exist in CHQ and LYMB | **Different protocols.** CHQ: ticket → PUT → create (HEAD check), plus API-proxied upload; 25 MB; no pending state. LYMB: `prepare` writes a *pending* row under an `org/<id>/` key, `If-None-Match` presign, `complete` verifies size **and** type and the uploader; soft delete; 4 MB. | The pilot uses LYMB's stronger two-phase protocol with CHQ's filename/disposition handling; limits are app policy. |
| Flutter documents exist | **They do not.** CHQ mobile has no HTTP client; LYMB's documents tab is mock data. | The Dart client is written to the contract and proven against shared fixtures, not extracted. |
| LYMB has Zod contracts | Confirmed (`zod` 3 API). CHQ uses Zod 4. | Toolkit contracts use the subset valid in both, shipped with Zod 4. |
| Suite is a source | Suite is MongoDB-based; its documented `apps/mobile` does not exist. | Not used for the pilot. |
| Inferring tenancy from instructions | Unsafe: CHQ says "not multi-tenant" and lists `organization_id` as forbidden; LYMB bans a "single-owner shortcut". Keyword inference called CHQ organization-scoped. | `profile init` refuses to guess; it shows the relevant lines and requires `tenancy.mode`. |

## 2. Decisions

- **D1 — Separate repository, sibling to CHQ.** `../clouds-kit`, independently versioned. CHQ has
  no build-time dependency on it (its CI does not need the sibling checkout); the boundary is a
  process boundary (`clouds` → `clouds-kit`).
- **D2 — Two binaries, one command tree.** `clouds-kit` owns `create | kit | skills | profile | doctor | release`.
  CHQ's existing `clouds` keeps `deploy | status | logs | stop` byte-for-byte and forwards the rest.
  Renaming CHQ's distributed binary would break installed servers.
- **D3 — Git-backed catalog + immutable artifacts, no registry service.** `releases/` holds versioned
  JSON artifacts (module/starter/skill: manifest + text files) and npm tarballs for runtime packages,
  each checksummed in `catalog/catalog.json` and `releases/SHA256SUMS`. A team pins a catalog with
  `git+https://…#<tag>`. A registry is justified only when artifacts must be private to subsets of
  users or binary assets appear.
- **D4 — Ownership is per file.** Stable runtime logic ships as a package (vendored tarball,
  checksum-recorded). Wiring is generated: `generated` files are toolkit-owned; `scaffold` files are
  app-owned from creation (scope, persistence, storage, audit, API transport); migrations are
  immutable once written.
- **D5 — Project profile is explicit.** `.cloudstech/profile.json` records tenancy, persistence,
  paths, web transport, Flutter package/state management, design skill, instruction files and
  verification overrides. Templates read only the profile and declared module options.
- **D6 — Headless capabilities, shared contracts.** One Zod contract per capability, one fixture set
  proven by TypeScript and Dart tests. Clients take an app-supplied transport, so apps that mandate an
  SDK (CHQ L6, LYMB L5) keep it.
- **D7 — Transactions and recovery.** Every mutating command runs under a journal (original bytes
  saved before first write). Failure → automatic rollback; a killed process → later commands refuse
  until `kit recover`. Proven by injected failure and crash tests.
- **D8 — Skills are portable and profile-driven.** Toolkit skills carry no application's rules; they
  point the agent at the target's instructions and profile. CHQ's own skills stay CHQ-specific.

## 3. Manifest format (`cloudstech.module/v1`)

Authoritative schema: `packages/kit/src/schema.ts`. Fields:

| Field | Purpose |
| --- | --- |
| `id`, `capability`, `version`, `summary` | Identity (exact semver). |
| `framework {id, range}`, `runtime {node, dart}` | Compatibility; checked against the target's `package.json` / `pubspec.yaml`. |
| `requires {packages, pubspec, modules, profile}` | Must already be present. |
| `assertions [{when, check, message}]` | Plan-time rules over profile + options (e.g. Kysely needs a database injectable). |
| `conflicts` | Modules that cannot coexist. |
| `options [{key, default, pattern}]` | `--set` values; defaults may read the profile (`profile:path|fallback`). |
| `packages`, `dependencies`, `devDependencies`, `conditionalDependencies` | What lands in `package.json`. |
| `env` | Variables documented into `.env.example` (names may be templated). |
| `contracts` | Wire contracts implemented. |
| `files [{source, target, ownership, when}]` | Installation effects. |
| `patches` | Narrow, idempotent source patches (`nest-module-import`); manual step when unsafe. |
| `migrations [{id, engine, source, dir, name}]` | Generated once per id, numbered after the app's newest migration. |
| `verify` | Verification profiles (`node-typescript`, `flutter`). |
| `upgrades [{from, notes}]` | Declared upgrade paths; anything else is refused. |
| `nextSteps`, `provenance` | Human follow-up; source repositories, commits and paths. |

Templates: `{{dot.path}}` and flat `{{#if a=b}}…{{else}}…{{/if}}`; an unknown value fails the plan.

## 4. Installation semantics

`kit add` / `kit upgrade` compute a plan, then apply it transactionally. File actions:
`create`, `adopt` (identical file already present), `update` (unedited generated file), `unchanged`,
`restore` (generated file was deleted), `keep-edited` (repair keeps edits), `keep-scaffold`,
`conflict` (edited file on upgrade → new version written to `<file>.kit-new`), `remove`,
`keep-removed`. A **foreign** file at a target path blocks a fresh install. The lock
(`.cloudstech/kit.lock.json`) records versions, artifact checksums, vendored package checksums,
options, each file's rendered hash and ownership, migrations, patches and pending conflicts.

## 5. Supported versions (pilot)

| Module | Framework range | Runtime | Notes |
| --- | --- | --- | --- |
| `documents-nestjs` 0.1.0, 0.2.0 | NestJS ≥10 <12 | Node ≥20.19 | CommonJS Nest apps; S3/R2 via `@aws-sdk` v3; Kysely ≥0.27 <0.30 optional. Proven on Nest 11. |
| `documents-next` 0.1.0 | Next.js ≥14 <17 | Node ≥20.19 | Needs `@tanstack/react-query` ≥5, React ≥18.2. Proven on Next 16.2 / React 19. |
| `documents-flutter` 0.1.0, 0.1.1 | Dart SDK ≥3.3 <4 | — | Riverpod 2 or 3 optional. Proven on Flutter 3.44 / Dart 3.10, Riverpod 3. |
| `nestjs-api` starter 0.1.0 | NestJS 11 | Node ≥22 | node:test, strict TS. |
| `@cloudstech/documents-core` 0.1.0, 0.2.0 | — | Node ≥20.19, browsers | ESM + CJS, Zod 4. |

## 6. Extension points

- **New capability**: `capabilities/<id>/` with `capability.json`, contract fixtures, an optional
  runtime package and one module per framework. Expose ports (persistence, storage, audit, scope);
  never assume an app's implementation.
- **New framework integration** for an existing capability: a new module that consumes the same
  runtime package/contract; Dart (or another language) proves the shared fixtures.
- **New starter**: `starters/<id>/` with a profile and verification profile; it must pass
  `doctor --verify` straight after `create`.
- **New patch kind or verification profile**: engine change in `packages/kit`, with scenario tests.

## 7. Known limitations

- No remote repository, published packages or signed artifacts yet (D3 needs a tag on a hosted remote).
- One starter (NestJS). Next.js and Flutter starters, Express and React Native integrations: not built.
- Documents: no versioning/supersede flow, folders, previews, or server-side virus scanning; the generic
  table uses `owner_key text` (LYMB would want `organization_id uuid` with composite FKs — edit the
  migration or supply your own `DocumentRecords`).
- NestJS module assumes CommonJS output (no `.js` import suffixes). Patching handles the common
  `@Module({ imports: [...] })` form only; otherwise it prints a manual step.
- Upgrades never merge text; edited generated files get `.kit-new` for a human to merge.
- `node-typescript` verification runs the app's `lint` script if present — CHQ's API lint uses
  `--fix`; use `verification.commands` to avoid mutating checks.
- CHQ executor: verification profiles run only inside CHQ's own repository worktree; delegating to a
  *separate* client repository needs a repository-selection design (later). The Flutter sandbox
  profile and durable artifact storage are not yet wired in Compose.

## 8. Naming

The project is **Clouds Kit** (repository and root package `clouds-kit`, binary `clouds-kit`). The
`@cloudstech/*` npm scope and the `.cloudstech/` project folder stay: they are the company namespace.
Generated-file headers in already-released module versions still read "Cloudstech toolkit" because
released artifacts are immutable; each module's next version carries the new name.
