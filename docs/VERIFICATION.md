# Verification record

Recorded November 18, 2026 on macOS (arm64), Node 25.2, pnpm 10.20, npm (bundled), Flutter 3.44.2 /
Dart 3.10, Docker 28. CHQ at `70f3e50` (`development`), LYMB `37a9a08`.

## Toolkit

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine scenarios (12) | `pnpm --filter @cloudstech/clouds-kit test` | pass — add/patch/migration numbering, repeat no-op, repair, injected-failure rollback (byte-identical), crash → refuse → recover, incompatible framework/dependency/option, assertions, foreign-file blocker, release immutability, upgrade with update/conflict/create/new migration, undeclared upgrade path refused, template rendering |
| Core tests (15) | `DOCUMENTS_TEST_DATABASE_URL=… pnpm --filter @cloudstech/documents-core test` | pass — two-phase upload, scope isolation, validation/limits/expiry, soft delete, fail-closed storage, filters, malformed ids, contract fixtures, client transport, optimistic remove + rollback (real `QueryClient`), shared prefetch key, `get` (0.2.0), **Kysely adapter on Postgres 16** (LIKE escaping, kind CASE parity, pending exclusion) |
| Catalog integrity | `clouds-kit release --check` | pass |

## Fresh application (`scripts/pilot.sh`) — all through the CLI

| Stage | Result |
| --- | --- |
| A. `create nestjs-api` → `doctor --verify` → `kit add documents-nestjs@0.1.0 --dry-run` (no writes) → add → verify | pass (3 tests: health + generated HTTP lifecycle + validation) |
| B. Repeat `kit add` | "Nothing to change", git tree clean |
| C. `documents-next` into a NestJS app; conflicting `@aws-sdk/client-s3` range | both refused with blockers |
| D. Injected failure at write 3 | rolled back, git tree clean |
| D. Process killed at write 3 | journal left; `doctor` errors; `kit upgrade` refused; `kit recover` → git tree clean |
| E. Upgrade 0.1.0 → 0.2.0 (unedited) | pass; verify passes incl. `GET /documents/:id` |
| F. Upgrade over an edited generated controller | edit kept; `.kit-new` written; doctor flags edit and unresolved conflict; after manual merge verify passes |
| F2. `create --set tenancy.mode=organization` + add | scope keyed by `user.organizationId`; verify passes |
| G. Catalog from `git+file://…#v0.2.0` | cloned, artifacts checksum-verified |
| H. `skills install` | 3 framework-matched skills with `agents/openai.yaml`; repeat is a no-op |

## Existing application — CHQ (`scripts/pilot-existing-chq.sh`, throwaway worktree)

| App | What ran | Result |
| --- | --- | --- |
| baseline | CHQ API typecheck, web `tsc`; mobile `flutter analyze` (1 pre-existing warning, 11 infos); mobile `flutter test` (pre-existing failure: default counter `widget_test.dart`) | recorded before any change |
| `apps/api` | `profile init` (tenancy explicit), plan into `src/documents` | **refused**: CHQ's own `documents.controller.ts` is foreign |
| `apps/api` | `kit add documents-nestjs@0.1.0` into `src/kit-documents` (Kysely via CHQ `DatabaseService`, `ops.kit_document`) → `doctor --verify` | typecheck, jest 13 suites / 60 tests, `nest build`: pass |
| `apps/api` | CHQ migrations on disposable pgvector Postgres | `038_documents_table` up |
| `apps/api` | Runtime smoke: Nest DI with CHQ `DatabaseModule`, generated scope, real Postgres | upload→complete→search (`100%`)→download→401 without user→soft delete: pass |
| `apps/api` | `kit upgrade documents-nestjs` → verify → migrate → smoke incl. `GET /:id` | pass; `039_documents_subject_index` up; both migrations down + re-apply clean |
| `apps/web` | `web.transport=custom` over `@chq/sdk` `request` (CHQ L6), `queryRoot=kit-documents` (avoids CHQ's `["documents","list",…]` keys) | typecheck, CHQ ESLint (raw-fetch ban) on new files, `next build`: pass |
| `apps/mobile` | `documents-flutter` 0.1.0 with Riverpod providers | no analyzer errors, 9/9 tests pass — **but 4 new infos** (`use_null_aware_elements`): drift CHQ forbids |
| `apps/mobile` | fixed as `documents-flutter` 0.1.1, applied with `kit upgrade` | whole-app analyze back to the 12-issue baseline; generated code 0 issues; 9/9 tests pass |

## CHQ changes

| Check | Result |
| --- | --- |
| `pnpm typecheck` (all packages) | pass |
| `pnpm build` (turbo, all apps) | pass |
| Lint `@chq/orchestrator`, `@chq/clouds-cli` | pass (full `pnpm lint` not run: the API's lint script uses `--fix`) |
| `@chq/clouds-cli` tests | 8/8 pass; forwarding exercised with `CLOUDS_KIT_BIN`; missing toolkit → clear error |
| `delegation:target-smoke` (new; disposable DB + repo) | pass — profile-driven design (none / missing → note / explicit override), `pnpm-workspace-package` and `flutter-app` selection, patch + manifest on success and failure, unsafe targets refused, `agents/` in snapshots |
| `delegation:smoke`, `skills:smoke` (existing) | pass (`turborepo-scaffold` now snapshots 2 resources incl. `agents/openai.yaml`) |
| `pnpm-workspace-package` profile in real Docker (`node:22-bookworm`, CHQ worktree, `apps/api`) | pass in 9m45s (exit 0): `pnpm install --frozen-lockfile` from the registry, dependency builds, then `apps/api` typecheck, jest and `nest build` — with the documents module installed |

## Not verified

- Real Cloudflare R2/S3 upload (no credentials used; storage was the in-memory adapter). CORS for
  direct browser PUTs must be configured per bucket.
- The `flutter-app` Docker profile (Flutter image not pulled) and a real OpenCode worker run.
- Next.js hooks rendering in a browser page (behavior covered by `QueryClient` tests; CHQ build only
  type-checks and bundles the module).
- A remote git catalog over HTTPS (proven with `git+file://`).

## Documented foundation (November 19, 2026)

Documentation, draft schemas (`schema-draft.ts`), the draft resolver (`compose-draft.ts`) and
illustrative examples (`docs/examples/`). The CLI and every released artifact are unchanged.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine scenarios and draft tests | `pnpm --filter @cloudstech/clouds-kit test` | pass: 24/24. That's the 12 existing scenarios plus 12 new ones: every example parses against its draft schema; no illustrative id appears in the catalog; schema rules (missing required module, required app defaulting to none, secret with a value, unjustified write permission, ungated deploy, published ports); the five `create` variants from the brief; the documented project manifest reproduced exactly; lock and manifest consistency; blockers. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (the Postgres adapter test needs a database; the draft code doesn't touch it) |
| Catalog integrity | `pnpm release:check` | pass. No artifact changed. |
| Bundle isolation | `grep v1alpha1 packages/kit/dist/clouds-kit.cjs` | no matches. The draft code isn't in the shipped CLI. |
| Documentation links | Script over every `*.md` in the repo and in `docs/`: relative paths and heading anchors | 102 links, 0 broken |

Not re-run: `scripts/pilot.sh` and `scripts/pilot-existing-chq.sh`. No engine, module, starter or
skill source changed, and the CLI bundle has no draft code.

## M1 — Project records and app targeting (November 19, 2026)

Toolkit 0.2.0: `project init|show|sync`, `cloudstech.project/v1` and `cloudstech.project-lock/v1`,
`--target`, capability resolution, project-root journal, root `doctor`/`kit recover`
([ADR-0012](adr/0012-project-aware-app-commands.md)). Released: skill `clouds-kit@0.2.0`. No module,
starter or runtime package changed.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine, project and draft tests | `pnpm --filter @cloudstech/clouds-kit test` | pass: 35/35. 11 new project scenarios run through the real CLI: discovery (framework specificity, no descent into apps or `node_modules`, roles); `--app` validation; root without `--target` refused; capability → module per app with the contract map; no implementation is a blocker; `--module` validated; whole-project no-op; injected failure restores every path, including the project lock; a crash leaves one root journal, app- and project-level commands refuse, and recover from inside an app restores; an unlisted app keeps an app-level journal; root `doctor` (framework mismatch, stale lock, `project sync`); `upgrade <capability>`; `skills install --target` deprecation. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (Postgres adapter test; `documents-core` unchanged) |
| Catalog integrity | `pnpm release` then `pnpm release:check` | pass. Only `skill clouds-kit@0.2.0` released. |
| Bundle isolation | `grep v1alpha1 packages/kit/dist/clouds-kit.cjs` | no matches |
| **M1 acceptance 1–2** | `scripts/pilot-project.sh "$(mktemp -d)"` | pass, P1–P6. Real apps: `nestjs-api` starter, Next.js 15.5.29 / React 19, `flutter create` on Flutter 3.44.2. `project init` found all three with correct roles. `kit add documents --target api\|web\|apps/mobile` installed `documents-nestjs@0.1.0`, `documents-next@0.1.0`, `documents-flutter@0.1.1`. Contract `documents.http/v1`: provider api, consumers mobile and web. Root `doctor --verify` ran api `typecheck`/`test`/`build`, web `typecheck` + `next build`, mobile `flutter analyze` + `flutter test`, all exit 0. Repeat add left a clean git tree. Injected failure left a clean tree. A crash left only the root journal; root `doctor` and an app-level command in another app refused; root `kit recover` left a clean tree. `kit upgrade documents --target api` → 0.2.0 and root verification passed again. |
| **M1 acceptance 3** | `scripts/pilot.sh "$(mktemp -d)"` | pass, stages A–H unchanged |
| Existing application, engine regression | `scripts/pilot-existing-chq.sh` (throwaway CHQ worktree at HEAD, disposable `pgvector/pgvector:pg16`) | pass. With no `project.json`, the engine behaves as before: it refuses CHQ's own documents slice; the API passes typecheck, jest and nest build; migrations apply and roll back; the HTTP lifecycle works; the upgrade 0.1.0 → 0.2.0 works; web passes typecheck, ESLint (no raw fetch) and next build; Flutter analyze and tests pass. |
| CHQ forwarding | `pnpm typecheck` and `pnpm test` in CHQ `tools/clouds-cli` (`project` added to `KIT_COMMANDS`) | pass, 8/8 |
| Documentation links | Script over every `*.md` (relative paths) | 118 links, 0 broken |

Not verified: a TTY prompt flow (none exists yet), React Native/Express apps in `project init`
(no modules exist for them yet), and `project init` against CHQ's own repository. CHQ has not adopted a
project manifest, and adopting one is the team's decision.
