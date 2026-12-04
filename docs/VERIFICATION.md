# Verification record

Recorded November 18, 2026 on macOS (arm64), Node 25.2, pnpm 10.20, npm (bundled), Flutter 3.44.2 /
Dart 3.10, Docker 28. Two private source applications were used: app A (an existing production
monorepo with a NestJS API, Next.js web app, Flutter mobile app and an agent orchestrator) at `70f3e50`,
and app B (a second production app) at `37a9a08`. They are referred to as app A and app B below.

## Toolkit

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine scenarios (12) | `pnpm --filter @cloudskit/clouds-kit test` | pass — add/patch/migration numbering, repeat no-op, repair, injected-failure rollback (byte-identical), crash → refuse → recover, incompatible framework/dependency/option, assertions, foreign-file blocker, release immutability, upgrade with update/conflict/create/new migration, undeclared upgrade path refused, template rendering |
| Core tests (15) | `DOCUMENTS_TEST_DATABASE_URL=… pnpm --filter @cloudskit/documents-core test` | pass — two-phase upload, scope isolation, validation/limits/expiry, soft delete, fail-closed storage, filters, malformed ids, contract fixtures, client transport, optimistic remove + rollback (real `QueryClient`), shared prefetch key, `get` (0.2.0), **Kysely adapter on Postgres 16** (LIKE escaping, kind CASE parity, pending exclusion) |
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

## Existing application — app A (`scripts/pilot-existing.sh`, throwaway worktree)

| App | What ran | Result |
| --- | --- | --- |
| baseline | app A API typecheck, web `tsc`; mobile `flutter analyze` (1 pre-existing warning, 11 infos); mobile `flutter test` (pre-existing failure: default counter `widget_test.dart`) | recorded before any change |
| `apps/api` | `profile init` (tenancy explicit), plan into `src/documents` | **refused**: app A's own `documents.controller.ts` is foreign |
| `apps/api` | `kit add documents-nestjs@0.1.0` into `src/kit-documents` (Kysely via app A's `DatabaseService`, `ops.kit_document`) → `doctor --verify` | typecheck, jest 13 suites / 60 tests, `nest build`: pass |
| `apps/api` | app A migrations on disposable pgvector Postgres | `038_documents_table` up |
| `apps/api` | Runtime smoke: Nest DI with app A's `DatabaseModule`, generated scope, real Postgres | upload→complete→search (`100%`)→download→401 without user→soft delete: pass |
| `apps/api` | `kit upgrade documents-nestjs` → verify → migrate → smoke incl. `GET /:id` | pass; `039_documents_subject_index` up; both migrations down + re-apply clean |
| `apps/web` | `web.transport=custom` over app A's own SDK `request` (its API-client rule), `queryRoot=kit-documents` (avoids app A's `["documents","list",…]` keys) | typecheck, app A's ESLint (raw-fetch ban) on new files, `next build`: pass |
| `apps/mobile` | `documents-flutter` 0.1.0 with Riverpod providers | no analyzer errors, 9/9 tests pass — **but 4 new infos** (`use_null_aware_elements`): drift app A forbids |
| `apps/mobile` | fixed as `documents-flutter` 0.1.1, applied with `kit upgrade` | whole-app analyze back to the 12-issue baseline; generated code 0 issues; 9/9 tests pass |

## App A changes (orchestrator and wrapper CLI)

| Check | Result |
| --- | --- |
| `pnpm typecheck` (all packages) | pass |
| `pnpm build` (turbo, all apps) | pass |
| Lint of app A's orchestrator and wrapper CLI packages | pass (full `pnpm lint` not run: the API's lint script uses `--fix`) |
| Wrapper CLI tests | 8/8 pass; forwarding exercised with `CLOUDS_KIT_BIN`; missing toolkit → clear error |
| `delegation:target-smoke` (new; disposable DB + repo) | pass — profile-driven design (none / missing → note / explicit override), `pnpm-workspace-package` and `flutter-app` selection, patch + manifest on success and failure, unsafe targets refused, `agents/` in snapshots |
| `delegation:smoke`, `skills:smoke` (existing) | pass (`turborepo-scaffold` now snapshots 2 resources incl. `agents/openai.yaml`) |
| `pnpm-workspace-package` profile in real Docker (`node:22-bookworm`, app A worktree, `apps/api`) | pass in 9m45s (exit 0): `pnpm install --frozen-lockfile` from the registry, dependency builds, then `apps/api` typecheck, jest and `nest build` — with the documents module installed |

## Not verified

- Real Cloudflare R2/S3 upload (no credentials used; storage was the in-memory adapter). CORS for
  direct browser PUTs must be configured per bucket.
- The `flutter-app` Docker profile (Flutter image not pulled) and a real OpenCode worker run.
- Next.js hooks rendering in a browser page (behavior covered by `QueryClient` tests; app A's build only
  type-checks and bundles the module).
- A remote git catalog over HTTPS (proven with `git+file://`).

## Documented foundation (November 19, 2026)

Documentation, draft schemas (`schema-draft.ts`), the draft resolver (`compose-draft.ts`) and
illustrative examples (`docs/examples/`). The CLI and every released artifact are unchanged.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine scenarios and draft tests | `pnpm --filter @cloudskit/clouds-kit test` | pass: 24/24. That's the 12 existing scenarios plus 12 new ones: every example parses against its draft schema; no illustrative id appears in the catalog; schema rules (missing required module, required app defaulting to none, secret with a value, unjustified write permission, ungated deploy, published ports); the five `create` variants from the brief; the documented project manifest reproduced exactly; lock and manifest consistency; blockers. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (the Postgres adapter test needs a database; the draft code doesn't touch it) |
| Catalog integrity | `pnpm release:check` | pass. No artifact changed. |
| Bundle isolation | `grep v1alpha1 packages/kit/dist/clouds-kit.cjs` | no matches. The draft code isn't in the shipped CLI. |
| Documentation links | Script over every `*.md` in the repo and in `docs/`: relative paths and heading anchors | 102 links, 0 broken |

Not re-run: `scripts/pilot.sh` and `scripts/pilot-existing.sh`. No engine, module, starter or
skill source changed, and the CLI bundle has no draft code.

## M1 — Project records and app targeting (November 19, 2026)

Toolkit 0.2.0: `project init|show|sync`, `cloudskit.project/v1` and `cloudskit.project-lock/v1`,
`--target`, capability resolution, project-root journal, root `doctor`/`kit recover`
([ADR-0012](adr/0012-project-aware-app-commands.md)). Released: skill `clouds-kit@0.2.0`. No module,
starter or runtime package changed.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine, project and draft tests | `pnpm --filter @cloudskit/clouds-kit test` | pass: 35/35. 11 new project scenarios run through the real CLI: discovery (framework specificity, no descent into apps or `node_modules`, roles); `--app` validation; root without `--target` refused; capability → module per app with the contract map; no implementation is a blocker; `--module` validated; whole-project no-op; injected failure restores every path, including the project lock; a crash leaves one root journal, app- and project-level commands refuse, and recover from inside an app restores; an unlisted app keeps an app-level journal; root `doctor` (framework mismatch, stale lock, `project sync`); `upgrade <capability>`; `skills install --target` deprecation. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (Postgres adapter test; `documents-core` unchanged) |
| Catalog integrity | `pnpm release` then `pnpm release:check` | pass. Only `skill clouds-kit@0.2.0` released. |
| Bundle isolation | `grep v1alpha1 packages/kit/dist/clouds-kit.cjs` | no matches |
| **M1 acceptance 1–2** | `scripts/pilot-project.sh "$(mktemp -d)"` | pass, P1–P6. Real apps: `nestjs-api` starter, Next.js 15.5.29 / React 19, `flutter create` on Flutter 3.44.2. `project init` found all three with correct roles. `kit add documents --target api\|web\|apps/mobile` installed `documents-nestjs@0.1.0`, `documents-next@0.1.0`, `documents-flutter@0.1.1`. Contract `documents.http/v1`: provider api, consumers mobile and web. Root `doctor --verify` ran api `typecheck`/`test`/`build`, web `typecheck` + `next build`, mobile `flutter analyze` + `flutter test`, all exit 0. Repeat add left a clean git tree. Injected failure left a clean tree. A crash left only the root journal; root `doctor` and an app-level command in another app refused; root `kit recover` left a clean tree. `kit upgrade documents --target api` → 0.2.0 and root verification passed again. |
| **M1 acceptance 3** | `scripts/pilot.sh "$(mktemp -d)"` | pass, stages A–H unchanged |
| Existing application, engine regression | `scripts/pilot-existing.sh` (throwaway app A worktree at HEAD, disposable `pgvector/pgvector:pg16`) | pass. With no `project.json`, the engine behaves as before: it refuses app A's own documents slice; the API passes typecheck, jest and nest build; migrations apply and roll back; the HTTP lifecycle works; the upgrade 0.1.0 → 0.2.0 works; web passes typecheck, ESLint (no raw fetch) and next build; Flutter analyze and tests pass. |
| App A wrapper forwarding | `pnpm typecheck` and `pnpm test` in app A's wrapper CLI (`project` added to its forwarded commands) | pass, 8/8 |
| Documentation links | Script over every `*.md` (relative paths) | 118 links, 0 broken |

Not verified: a TTY prompt flow (none exists yet), React Native/Express apps in `project init`
(no modules exist for them yet), and `project init` against app A's own repository. App A has not adopted a
project manifest, and adopting one is the team's decision.

## M2 — Framework starters (November 20, 2026)

Toolkit 0.3.0. Released: `nestjs-api@0.2.0`, `nextjs-web@0.1.0`, `flutter-app@0.1.0`. Profile
gains optional `server{port, corsOriginsEnv}` and `flutter.apiBaseDefine`. Starter files and next
steps now render with the final profile. No module or runtime package changed.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine, project, starter and draft tests | `pnpm --filter @cloudskit/clouds-kit test` | pass: 40/40. New: every released starter renders with no template syntax left; `--set server.port`, `server.corsOriginsEnv`, `web.apiBaseEnv` and `flutter.apiBaseDefine` reach config, tests, `package.json`, `.env.example` and `pubspec.yaml`; starters the booking example pins are released, and the Bookly example lock carries their real checksums. The test also caught that `--set server.port=…` arrived as a string, so the schema now coerces that field. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (`documents-core` unchanged) |
| Catalog integrity | `pnpm release` then `pnpm release:check` | pass |
| **M2 acceptance 1–3** | `scripts/pilot-starters.sh "$(mktemp -d)"` | pass, S1–S4. Straight after `create`: `nestjs-api` 0.2.0 typecheck/test (7 tests, including CORS allow and deny)/build; `nextjs-web` typecheck/test/`next build` on Next 16.4; `flutter-app` analyze/test on Flutter 3.44.2 / Dart 3.12. Strict `flutter analyze` (infos fatal): no issues. `kit add documents` then resolved to `documents-nestjs@0.2.0`, `documents-next@0.1.0` and `documents-flutter@0.1.1`, and all three verified. `flutter create --platforms=ios,android .` added runners, kept `lib/` and `test/`, still zero issues, 13 tests pass. |
| Regression: fresh app | `scripts/pilot.sh` | pass, A–H (now on `nestjs-api` 0.2.0) |
| Regression: multi-app | `scripts/pilot-project.sh` | pass, P1–P6 |
| Documentation links | Script over every `*.md` (relative paths) | 120 links, 0 broken |

Found and fixed during the proof: `flutter create .` adds `test/widget_test.dart` referencing a
`MyApp` class when that file is missing, which broke analysis. The starter's widget test now uses
that file name, so `flutter create` keeps it. The unreleased `flutter-app@0.1.0` artifact from the
first attempt was never committed, and was regenerated.

Not verified: iOS/Android device builds of the Flutter starter (runners are generated by Flutter,
not shipped), and the existing-app pilot. No module changed and app A does not use the starters.

## M3 — Blueprint engine (November 21, 2026)

Toolkit 0.4.0. Released: blueprint `documents-app@0.1.0` (catalog/v2), `nestjs-api@0.3.0` (adds a
dependency-free `dev` script), skill `clouds-kit@0.3.0`. No module or runtime package changed.
Design: [ADR-0013](adr/0013-blueprint-engine.md). Node 25.2, Flutter 3.44.2.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine tests | `pnpm --filter @cloudskit/clouds-kit test` | pass: 53/53. New `blueprint.test.ts` (13): non-TTY selection lists the flags, `--yes`, prompts re-ask invalid answers; release refuses planned/illustrative status, unreleased pins, framework and capability mismatches, missing templates and id clashes; contract majors compared; the journal removes the directories it created (and a created root on `recover`); dry run writes nothing; four blocked combinations leave no directory; a web-only project's records and README; an injected failure at the last app file leaves nothing (or an empty directory as it was); a create inside a project is refused. |
| Core tests | `pnpm test` (no `DOCUMENTS_TEST_DATABASE_URL`) | 14 pass, 1 skipped (`documents-core` unchanged) |
| Catalog integrity | `pnpm release` then `pnpm release:check` | pass |
| **M3 acceptance 1–5** | `scripts/pilot-blueprint.sh "$(mktemp -d)"` | pass, B1–B8 (two full runs). **B1:** `--yes` (api + web + mobile, ports moved with `--set api:server.port=4310`), `--web nextjs --mobile none`, `--web none --mobile flutter`: each root `doctor --verify` passed every app (api typecheck/test/build, web typecheck/test/`next build`, mobile analyze/test including the example widget test) and `contract-compatibility: documents.http/v1 — same major`; strict `flutter analyze --fatal-infos` clean. **B2:** non-TTY without flags fails listing `--backend/--web/--mobile` and `--yes`. **B3:** failure injected at write 64 of 69 (the last mobile file) → no directory; a pre-existing empty directory stays empty; a kill at the same write leaves the journal, `doctor` refuses, `kit recover` removes everything. **B4:** no client, `--web react`, `--backend express`, `--without documents`, non-empty target: refused, nothing written. **B5:** in a copy of the toolkit, `release` refused a pin to `documents-next@0.9.0` and a `planned` choice, writing nothing. **B6:** `dev --print` showed `PORT`/`CORS_ORIGINS` for the API and `PORT`/`NEXT_PUBLIC_API_URL` for web, and the Flutter `--dart-define`; `dev` served `/health` and `/documents` (web, 200), the API allowed the web origin, `/documents` on the API answered 401 (no identity yet), and both stopped on SIGTERM. **B7:** `--no-install` recorded `pending`, `doctor` reported it, `project install` cleared it, verified. **B8:** an edited example is not drift; `kit add documents --target web` changed nothing. |
| Regression: fresh app | `scripts/pilot.sh` | pass, A–H (now on `nestjs-api` 0.3.0) |
| Regression: multi-app | `scripts/pilot-project.sh` | pass, P1–P6 |
| Regression: starters | `scripts/pilot-starters.sh` | pass, S1–S4 |
| App A wrapper forwarding | app A's wrapper CLI: `tsc --noEmit`, `tsx --test` | pass, 8/8 (`dev` added to the forwarded commands) |
| Documentation links | Script over every `*.md` (relative paths) | 136 links, 0 broken |

Found and fixed during the proof: the first Flutter example called `Uri.parse` on `UploadTicket.url`,
which is already a `Uri`, and the analyzer failed verification. The unreleased, uncommitted
`documents-app@0.1.0` artifact was regenerated with the fix. A unit test first matched a blocker
against the error message instead of its details; the engine was right and the test was corrected.

Not verified: iOS/Android device runs of the generated Flutter app (`dev --only mobile` needs a
device), the existing-app pilot (no module changed), real uploads (they need bucket credentials and
real authentication, M4), and `--pm pnpm` for blueprint installs (npm was used throughout). The API's
dev loop restarts once at startup because the first `tsc --watch` pass re-emits; this is harmless and
noted in ARCHITECTURE §16.

## M4 (partial) — auth, December 3, 2026

macOS (arm64), Node 25.2, pnpm 10.20, Flutter 3.44.2.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine and capability tests | `pnpm test` | pass — 54 engine tests (incl. `auth-app` replacing starter entry files); documents-core 14 pass, 1 skipped (needs a disposable Postgres) |
| Release | `pnpm release && pnpm release:check` | pass — released auth-nestjs, auth-next, auth-flutter 0.1.0; documents-next 0.2.0; flutter-app 0.2.0; blueprint auth-app 0.1.0 |
| Blueprint, all apps | `create auth-app demo --yes` → `doctor --verify` | pass — api, web and mobile verify; `auth.http/v1` same major for every consumer |
| auth-nestjs in a fresh API | `create nestjs-api` → `kit add auth` → `doctor --verify` | pass — generated HTTP tests cover cookie and bearer sessions, validation, 409, 401, forged token |
| auth + documents | `kit add documents` after auth, live API | pass — `/documents` 401 when signed out, lists for the cookie session |
| auth-flutter | `create flutter-app` → `kit add auth-flutter` → analyze/test; examples rendered | pass — `flutter analyze --fatal-infos` clean, 26 tests |
| Web, in a browser | `clouds-kit dev` in an `auth-app` project | pass — field errors, sign-up, signed-in shell, then `kit add documents` (api, web `--set page=example`) on the running project: the page renders inside the shell for the signed-in user, and the session survives the API restart |

**Not verified:** the Flutter app on a device or simulator against a live API; `scripts/pilot*.sh`
(not re-run for this change); `pilot-existing.sh` for the new modules; uploads against real S3/R2.
**Known:** while `kit add` runs `npm install` under `clouds-kit dev`, the API's watcher may crash
once and restart when the install finishes.

## M4 (partial) — records, December 4, 2026

macOS (arm64), Node 25.2, pnpm 10.20, Docker (Postgres 16 image), on branch `rebrand/cloudskit`.

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine and capability tests | `pnpm test` | pass — 58 engine tests incl. `records.test.ts` (shared field model against the `records.http/v1` fixtures, option patterns agree with `parseFields`, every module file renders for file/postgres/memory); documents-core 14 pass |
| Release | `pnpm release && pnpm release:check` | pass — released records-nestjs 0.1.0, records-next 0.1.0 |
| Records proof, file store | `scripts/pilot-records.sh "$(mktemp -d)"` | pass — `create auth-app` → `kit add records` to api and web (`name=tasks`, `fields=title:string,done:boolean,due:date?`, `page=example`); missing name and reserved field refused; `doctor --verify` (typecheck, generated e2e + client contract tests, build) in both apps, `records.http/v1` compatible; live API: 401 signed out, create/list/get/patch/delete for one user, another user gets an empty list and 404 on read/update/delete, 400 fieldErrors, record survives a restart |
| Records proof, Postgres | `RECORDS_TEST_DATABASE_URL=postgres://…@localhost:55432/postgres scripts/pilot-records.sh …` (throwaway `postgres:16` container) | pass — `name=expenses fields=title:string,amount:number,category:string,spentOn:date store=postgres`: generated store test migrates twice and isolates owners; live API with `DATABASE_URL` runs the same CRUD/isolation checks; `\d expenses` shows typed, NOT NULL columns plus id/owner_id/timestamps and the owner index |
| Demo app, all roles | `create auth-app taskflow --yes`, the two `kit add records` commands, `doctor --verify` | pass — api, web and mobile verify |
| Web, in a browser | API + `next dev` for that app, signed in | pass — `/tasks` renders inside the signed-in shell; create, edit (date, checkbox), inline toggle and delete all reach the API |
| Fresh app baseline | `scripts/pilot.sh "$(mktemp -d)"` | **fails before records is involved**: stage A pins `documents-nestjs@0.1.0`, which the rebrand removed from `releases/` (only 0.2.0 exists). Pre-existing on `rebrand/cloudskit`; not changed here |

**Not verified:** `scripts/pilot-blueprint.sh`, `pilot-project.sh` and `pilot-existing.sh` (no
engine, starter or blueprint change); records-flutter (not built). **Known:** one resource per app
(the lock is keyed by module id); the sidebar link in `lib/navigation.ts` is added by hand.

## fullstack blueprint 0.1.0 and toolkit 0.5.1, December 4, 2026

macOS (arm64), Node 25.2, pnpm 10.20, Flutter 3.44.2, Docker 29.2 (Compose 5.0).

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine and capability tests | `pnpm test` | pass: 61 engine tests (new: interactive prompts, fullstack defaults, scaffold root files, secrets without values, v1 Kiro hooks, api + mobile variant); documents-core 14 pass, 1 skipped |
| Release | `pnpm release && pnpm release:check` | pass: released blueprint fullstack 0.1.0; nothing else changed |
| Blueprint pilot | `scripts/pilot-blueprint.sh "$(mktemp -d)"` | pass: B1–B8 unchanged |
| Fullstack pilot | `scripts/pilot-fullstack.sh "$(mktemp -d)"` | pass: F1 `create fullstack --yes` then `doctor --verify` (api, web; `auth.http/v1`); F2 compose, Dockerfiles, `.kiro` files present, secrets empty; F3 `clouds-kit dev`: register 201 with an httpOnly cookie and CORS for the web origin, `me` 200/401, login 200, wrong password 401, web `/` and `/sign-in` 200; F4 `docker compose up --build`: postgres healthy and answering `psql`, api `DATABASE_URL` → `postgres:5432`, the same auth flow through the published ports with a `Secure` cookie, the web bundle calls the published API port, `down -v` removes the volumes |
| Interactive create | `clouds-kit create fullstack spendly` on a TTY | pass: the required api is stated rather than asked, web and mobile are asked, and an invalid answer is explained and asked again |

**Not verified:** sign-in in a real browser against the compose stack (only curl was used; the
production cookie is `Secure`, which Chrome and Firefox accept on `http://localhost` and Safari may
not); the Flutter variant of `fullstack` beyond the engine test; `--pm pnpm` Docker builds (the
Dockerfiles use npm); Kiro actually loading the generated steering and hooks (the format follows
kiro.dev docs for hooks v1 and steering front matter but was not opened in Kiro).

## Release history restored, December 4, 2026

macOS (arm64), Node 25.2, pnpm 10.20, on branch `fix/restore-history-releases` (from `rebrand/cloudskit`).

The rebrand rebuilt `releases/` from current source and dropped every older version. These are restored,
rebranded the same way as the current tree: modules documents-nestjs 0.1.0, documents-next 0.1.0,
documents-flutter 0.1.0; starters flutter-app 0.1.0, nestjs-api 0.1.0 and 0.2.0; skill clouds-kit 0.1.0
and 0.2.0; package `@cloudskit/documents-core` 0.1.0 (tarball + `.source.sha256`). Each artifact came from
the real `release` command: the old artifact was unpacked into a temporary toolkit root as source
(`cloudstech`→`cloudskit`, `Cloudstech`/`Clouds Kit`→`CloudsKit`, provenance → the neutral wording the
current manifests use), released there, and copied back. Each rebuilt JSON artifact is byte-identical to the
old one with the same text substitution applied. documents-core 0.1.0 had no source in git (only its tarball),
so it was rebuilt from the current source minus the `get` additions of 0.2.0. Its compiled output matches the
old 0.1.0 tarball except for the package name, the neutral comments current source uses, and `LICENSE`, which
are the same differences as the current 0.2.0 rebuild.

| Check | Command | Result |
| --- | --- | --- |
| Release | `pnpm release && pnpm release:check` | pass — every current version unchanged; `kit list` shows the older versions |
| Names | `grep -rE 'cloudstech\|Cloudstech\|Clouds Kit\|CHQ\|LYMB\|lymb\|Lamat\|lamat' releases catalog` | clean (case-insensitive hits are only `prefetchQuery`) |
| Typecheck, tests | `pnpm typecheck && pnpm test` | pass — 58 engine tests; documents-core 14 pass |
| Fresh application | `scripts/pilot.sh "$(mktemp -d)"` | pass — stages A–H, including `documents-nestjs@0.1.0` and the 0.1.0 → 0.2.0 upgrade |
| Blueprint | `scripts/pilot-blueprint.sh "$(mktemp -d)"` | pass — B1–B8 |
| Multi-app | `scripts/pilot-project.sh "$(mktemp -d)"` | pass — P1–P6 |

**Not verified:** `pilot-existing.sh`, because no module source changed.

## Demo flow: fullstack + records on Postgres under Docker Compose, December 4, 2026

The [demo](DEMO.md) path, run with the built CLI on the merged branch:

- `create fullstack taskflow --yes`, then `kit add records` for api (`name=tasks`,
  `fields=title:string,done:boolean,due:date?`, `store=postgres`) and web (`page=example`).
  `doctor --verify` passed.
- `.env` from `.env.example` with generated secrets and ports 4500/4501/55500, then
  `docker compose up --build -d`: postgres and api healthy, web serving.
- curl: `GET /tasks` without a session → 401. `POST /auth/register` → 201. `POST /tasks` → 201.
  `GET /tasks` → 200 with the record.
- Postgres: `\d tasks` shows the table generated from the field spec (`title text NOT NULL`,
  `done boolean NOT NULL`, `due date` nullable, `id`, `owner_id`, timestamps, index
  `tasks_owner_created_idx`).
- Chrome (DevTools MCP): signed in at `/sign-in` → redirected to `/` → `/tasks` lists the record in
  the signed-in shell. Toggling **Done** persisted (`done = t` in Postgres).
- Gap: the sidebar does not get a Tasks link automatically (no engine patch kind for it). Adding
  it is a one-line edit to the app-owned `apps/web/lib/navigation.ts`.
- `docker compose down -v` removed everything.

## records-flutter 0.1.0, December 4, 2026

macOS (arm64), Node 25.2, pnpm 10.20, Flutter 3.44.2, on branch `spec/records-flutter`
(spec: `.kiro/specs/records-flutter/`).

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `pnpm typecheck` | pass |
| Engine and capability tests | `pnpm test` | pass — 62 engine tests; `records.test.ts` now also checks that records-flutter refuses what `parseFields` refuses, shares the `name`/`fields` option patterns and defaults with records-next and records-nestjs, keeps only the example screen conditional, and renders every file for both demo specs; documents-core 14 pass |
| Release | `pnpm release && pnpm release:check` | pass — released records-flutter 0.1.0; the catalog's `records` capability lists records-flutter, records-nestjs, records-next |
| Fresh project, mobile | `create auth-app tf --yes`, `kit add records --target mobile --set name=tasks --set fields="title:string,done:boolean,due:date?" --set screen=example`, the screen added to `AppShell` as a `ShellDestination` in `apps/mobile/lib/main.dart` (with a small `AuthRecordsTransport` that wraps `HttpAuthTransport` and maps `AuthApiException` to `RecordsException`), then `doctor --verify` | pass — `flutter analyze` (also clean with `--fatal-infos`) and `flutter test` (56 tests, including the generated records contract and controller tests); a malformed spec (`fields=title,id:string`) is refused before any write |
| Same project, with the API | `kit add records --target api` (same spec), `doctor --verify` | pass — api, web and mobile verify; `records.http/v1`: api provides, mobile consumes, same major |
| Live API from Dart | a throwaway `flutter test` in that app against the built API on port 4377 (removed afterwards) | pass — 401 signed out; sign up through `AuthController`; `RecordsController` load, create (date as `DateTime`), update clearing `due`, `get`, 400 with `fieldErrors.title = Required`, remove, then 404 |
| Second spec and the example screen | the module files rendered for `expenses` / `title:string,amount:number,category:string,spentOn:date` and for `tasks` into a scratch auth-app mobile app, plus a throwaway widget test (list, empty-form validation, create, edit, swipe to delete) | pass for both specs; `flutter analyze --fatal-infos` clean |
| Records regression | `scripts/pilot-records.sh "$(mktemp -d)"` | pass — R1–R3 (R4 Postgres skipped: no `RECORDS_TEST_DATABASE_URL`) |
| Blueprint regression | `scripts/pilot-blueprint.sh "$(mktemp -d)"` | pass — B1–B8 |

**Not verified:** the example screen on a device or simulator (no platform runners in the starter;
covered only by the widget test above); `pilot-existing.sh` (no existing app uses records);
`pilot.sh` and `pilot-project.sh` (no engine change). **Known:** the module does not wire
`main.dart` (no patch kind for it); the developer adds the `ShellDestination` and the transport
adapter by hand, as the module's next steps say.

## Showcase apps: TaskFlow and Spendly (`scripts/showcase.sh`), December 4, 2026

Spec `.kiro/specs/showcase-apps/`. Built CLI from this checkout (toolkit 0.5.1), Docker 29, Node 22.

- **Generation.** `scripts/showcase.sh examples` created `examples/taskflow` and `examples/spendly`
  with only `create fullstack … --yes` (Spendly: `--set api:server.port=4000 --set
  web:server.port=4001`) and `kit add records` for api (`store=postgres`) and web
  (`page=example`), printed as they ran, then set Spendly's `.env.example` ports
  (4000/4001/5433). The mobile step printed `SKIPPED mobile records: records-flutter is not
  released in this catalog` (and the fullstack default is `--mobile none`). `doctor --verify`
  passed in both, exit 0. A second run into a scratch directory gave the same result.
- **Hand-written files** (all `example`/`scaffold`, so `doctor` stays clean): app name, sidebar
  link, dashboard page, `lib/dashboard.ts` with `test/dashboard.test.ts`, a few CSS classes.
  After them, `doctor --verify` passed again in both projects (web tests 14/14 in each, including
  5 TaskFlow and 5 Spendly dashboard tests); `contract-compatibility` reported `auth.http/v1` and
  `records.http/v1` compatible in both.
- **Both under `clouds-kit dev` at once.** Each project's `docker compose up -d postgres` and
  `DATABASE_URL` in its git-ignored `apps/api/.env`, then `clouds-kit dev` in each: TaskFlow on
  3000/3001, Spendly on 4000/4001, no clash. curl against each: web `/` and `/tasks` | `/expenses`
  200; `GET` without a session 401; register 201; me 200; create 201; list 200 with the record.
  psql showed the row in each database. Chrome (DevTools MCP): TaskFlow's dashboard showed the
  empty state with a link to `/tasks` for a new user, then open 4 / done 1 / due-or-overdue 2 with
  a "Needs attention" list after five tasks; Spendly's showed this month's total 166.90 and a
  Food / Transport / Fun bar list (an expense from last month excluded), amounts in the browser
  locale with no currency symbol.
- **Both under `docker compose up --build -d` at once.** All six containers healthy (api 3000 and
  4000, web 3001 and 4001). curl in each: 401 signed out; register 201; create 201; list 200;
  PATCH 200 (TaskFlow `done=true` and a new title, Spendly `amount=38.25`); GET 200 with the
  change; a second create 201; DELETE 204; GET of the deleted record 404. psql: `tasks` and
  `expenses` each held exactly the kept row. Chrome: both dashboards rendered signed in with the
  production builds. `docker compose down -v` in each removed the containers and volumes.
- **Environment deviation.** Host ports 5432 and 5433 were already held by Postgres servers on
  this machine (not started by the proof), so the proof's own (git-ignored) `.env` files
  published Postgres on 55432 and 55433. The committed defaults stay 5432 and 5433.
- **Found: one browser, two apps.** Both APIs set a cookie named `session` on `localhost`, and
  cookies ignore ports, so signing in to Spendly in the same browser profile signs TaskFlow out
  (it returned to `/sign-in`). For the side-by-side shot use two browser profiles (or one normal
  and one private window). Not changed here: renaming the cookie is an auth module change.
- Toolkit checks on the branch: `pnpm typecheck` passed; `pnpm test` passed (kit 61/61,
  documents-core 14/14); `pnpm release:check` reported every asset unchanged (nothing in
  `examples/` is released).

### Side by side in one browser (per-app cookie names)

Each example API now sets its own session cookie (`taskflow_session`, `spendly_session`) in the
app-owned `apps/api/src/auth/auth.providers.ts`. `doctor --verify` passed in both. With both
Compose stacks up (3000/3001 and 4000/4001), Spendly's register answered `Set-Cookie:
spendly_session=…`. In one Chrome profile: signed up in TaskFlow, then in Spendly, then reloaded
TaskFlow's dashboard, which was still signed in ("Good to see you, Ada"). Both stacks taken down
with `down -v`.

### Composing features in one project (2026-12-04)

The README's "Put them together" flow, through the built CLI: `create fullstack shell --yes`, then
`kit add records` (api `name=notes`, web `page=example`) and `kit add documents` (api, web
`page=example`) in the same project, `project install --all`, then root `doctor --verify`.
Pass: api has auth-nestjs, records-nestjs and documents-nestjs; web has auth-next, records-next and
documents-next; every app's typecheck, tests and build passed; `contract-compatibility` reported
`auth.http/v1`, `records.http/v1` and `documents.http/v1` at the same major. Not run live against a
bucket (documents needs S3-compatible credentials).

### The demo flow: shell, feature, theme (2026-12-04)

The flow in [DEMO.md](DEMO.md), through the built CLI: `create fullstack studio --yes`, then
`kit add records` (api `name=projects`, `fields=name:string,budget:number,launch:date?`, file store;
web `page=example`), then `kit add documents --target api --dry-run` (printed the plan and wrote
nothing). `clouds-kit dev`: web 200, register 201, `POST /projects` 201, list 200, signed out 401. In
Chrome: signed in, `/projects` listed the record. Theming: changed only `--accent` (light and dark)
and `--radius` in the app-owned `app/globals.css`, and added `/projects` to `lib/navigation.ts`.
After a reload the generated page used the new accent (button, avatar, active link) and the rounder
corners, and Projects was in the sidebar. `clouds-kit doctor` reported no drift. The Kiro prompt
itself was not run here; DEMO.md says to rehearse it.

TaskFlow template on the demo's ports: `.env` with `API_PORT=8000`, `WEB_PORT=8001`,
`POSTGRES_PORT=55432`, then `docker compose up --build -d`. Web 200, register 201, CORS preflight
allowed `http://localhost:8001`. Then `down -v`, and the `.env` was removed.

### Toolkit 0.5.2: yes/no questions for optional apps (2026-12-04)

`create <blueprint>` on a terminal now asks "Add a web app (nextjs)? [Y/n]" and "Add a mobile app
(flutter)? [y/N]" for an optional app with one framework (the capital letter is the default; `y`,
`yes`, the framework name, `n`, `no` and `none` are accepted). It prints the flags that skip the
questions, and the choice after each answer. Proof: `blueprint.test.ts` (two scenarios), engine
tests 63/63, `pnpm typecheck`; a real pseudo-terminal run of `create fullstack studio --dry-run`
(Enter, then `y`) planned api + web + mobile; `scripts/pilot.sh`, `pilot-project.sh` and
`pilot-blueprint.sh` passed; `pnpm release:check` reported every asset unchanged. Flags and
`--yes` behave as before.

## TaskFlow attachments (records + documents), December 4, 2026

`examples/taskflow` gained the `documents` capability (`kit add documents --target api|web`, through
the built CLI) and app-owned code that attaches files to tasks. Docker Compose (TaskFlow on
8000/8001/55432, MinIO on 9000), Chrome.

| Check | Result |
| --- | --- |
| `clouds-kit doctor --verify` in `examples/taskflow` | pass — api and web typecheck, test and build; `auth.http`, `records.http`, `documents.http` compatible |
| API over curl: register → create task → prepare upload (`subjectType=task`) → PUT to MinIO → complete → list by task → signed download returns the bytes | pass |
| Policy and scope: `subjectType=project` refused (400); a second user lists 0 files for the first user's task | pass |
| MinIO CORS preflight for `PUT` from `http://localhost:8001` | pass (204, origin echoed) |
| Browser: sign up, create a task, upload a file in **Attachments**, list it, rebuild the web container and see it again (Postgres `task_documents`), download (MinIO 200), delete the task | pass — the task is deleted and its file soft-deleted; no console errors |

### Spendly receipts, same day

Same change for `examples/spendly` (subject `expense`, table `expense_documents`, MinIO on 9002).
`doctor --verify` passes (api and web typecheck, test, build; three contracts compatible). Over
curl: upload → complete → list → download, and `subjectType=task` refused. In Chrome at
http://localhost:4001: create an expense, upload a receipt, the dashboard shows "1 receipt on file",
download (MinIO 200), delete the expense (receipt soft-deleted); no console errors.

## spendly blueprint 0.1.0 and toolkit 0.5.3, December 4, 2026

Blueprint choices may pin `moduleOptions` per capability (the `--set` options for that module);
existing blueprints are unchanged (`release:check` clean). `create spendly myspend --yes` with the
built CLI: 103 files, records (`expenses`, file store) and documents installed in api and web, the
Spendly screens as `example` files. `doctor --verify` passes (api and web typecheck, test, build;
auth, records and documents contracts compatible). `clouds-kit dev` (ports moved to 5100/5101
because 3000/3001 were in use): register, create an expense (201), the web app serves Spendly;
documents answer 503 without a bucket, as documented.
