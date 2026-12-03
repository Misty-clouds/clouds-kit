# CloudsKit — roadmap

Milestones are sequenced by dependency, not by date. A milestone is done only when **every**
acceptance criterion is proven by a command recorded in [VERIFICATION.md](VERIFICATION.md).
Design references: [ARCHITECTURE.md](ARCHITECTURE.md) and [adr/](adr/README.md).

```text
M0 foundation ─▶ M1 project engine ─▶ M2 starters ─▶ M3 blueprint engine ─▶ M4 auth ─▶ M5 booking + sample app
                                                         │                                  │
                                                         ├─▶ M6 CI presets ─────────────────┤
                                                         └─▶ M7 infra presets (needs I1) ───┘
                                                                                             ▼
                                                               M8 framework expansion (Express, React, RN)
Independent tracks:  D1 distribution (needs authorization)   C1 orchestrator durable artifacts   I1 deploy-tool pre-deploy job
```

**Why this order:**
- The composition engine (M1, M3) is proven with assets that already work (documents), so engine bugs
  and booking-design bugs never show up at the same time.
- Auth comes before booking because booking scopes reservations by identity, and auth can be
  extracted from code proven in existing production apps.
- Framework expansion comes last, because each framework multiplies the work of every capability.

---

## M0 — Documented foundation · **Done**

- [x] Architecture, manifests, ADRs, roadmap, contributor and agent instructions describe the direction.
  Every command and asset is labelled works, draft, proposed or future.
- [x] Draft `v1alpha1` schemas for blueprint, CI preset, infrastructure preset, project manifest and
  project lock (`schema-draft.ts`).
- [x] A pure `resolveComposition` implements the selection rules.
- [x] Illustrative examples validate against the drafts. The five `create` variants from the brief
  resolve as documented. No illustrative id appears in the release catalog (`schema-draft.test.ts`).

## M1 — Project records and app targeting · **Done** (toolkit 0.2.0, [ADR-0012](adr/0012-project-aware-app-commands.md))

- [x] `.cloudskit/project.json` and `project.lock.json` moved to `schema.ts` as `v1`.
- [x] `clouds-kit project init` adopts an existing multi-app repository. It discovers apps by
  framework (or takes `--app name=path`), writes `project.json` for review, and infers nothing about
  tenancy. `project show` and `project sync` were added.
- [x] `--target <app name|path>` on `kit add|upgrade|info`. `skills install --target` is renamed to
  `--dir`, with a deprecation warning.
- [x] `kit add <capability>` resolves to the target's framework module. It is a blocker when none
  matches, and needs `--module` when several do. `kit upgrade <capability>` resolves to the
  installed module.
- [x] Project-root journal (ADR-0006). Commands refuse while a journal exists at either level, and
  `kit recover` at the root restores.
- [x] `doctor` at the root reconciles project and app locks, and `--verify` verifies every app.

**Acceptance** (proof: [VERIFICATION.md](VERIFICATION.md#m1--project-records-and-app-targeting-november-19-2026)):
1. [x] In a throwaway three-app layout (`apps/api` NestJS, `apps/web` Next.js, `apps/mobile`
   Flutter), `project init` and then `kit add documents --target <each app>` install the NestJS,
   Next.js and Flutter modules respectively, and `doctor --verify` passes at the root
   (`scripts/pilot-project.sh` P1–P3).
2. [x] `kit add documents --target apps/api` repeated is a no-op. Injected failure and crash scenarios
   (pilot stage D) pass at the project root (P4–P5).
3. [x] All existing pilot stages A–H still pass unchanged (`scripts/pilot.sh`).

**Deferred by design:** interactive prompts on ambiguity (M3, with `create` prompting), and
provides/consumes in module manifests (ADR-0010). Until then, the contract map treats the backend app
as the provider.

## M2 — Framework starters for composition · **Done** (toolkit 0.3.0)

- [x] `nestjs-api` 0.2.0: typed env config (`src/config.ts`), CORS origins from env, port from profile.
- [x] New `nextjs-web` (Next.js 16, TanStack Query) and `flutter-app` starters. Flutter is native:
  `pubspec`, `flutter_lints`, analyzer and tests. Platform runners are added later with
  `flutter create .`, because artifacts are text-only.
- [x] Profile additions: `server.port`, `server.corsOriginsEnv`, `flutter.apiBaseDefine`. Starter files
  are rendered with the final profile, so values set at `create` reach the code.

**Acceptance** (proof: [VERIFICATION.md](VERIFICATION.md#m2--framework-starters-november-20-2026)):
1. [x] Each starter passes `doctor --verify` straight after `create` (`scripts/pilot-starters.sh` S1).
2. [x] `kit add documents` installs `documents-next` and `documents-flutter` (and `documents-nestjs`)
   into the new starters, and each verifies (S3).
3. [x] `flutter analyze` with fatal infos reports zero issues on the generated app, after documents,
   and after `flutter create .` adds platform runners (S2–S4).

## M3 — Blueprint engine (proven with documents) · **Done** (toolkit 0.4.0, [ADR-0013](adr/0013-blueprint-engine.md))

- [x] `cloudskit.blueprint/v1`, catalog/v2, and `release` support for blueprints, with pins checked.
- [x] `create <blueprint> <name>`: role flags, `--with/--without`, `--yes`, TTY prompts, `--dry-run`,
  `--json`, plus `--set <app>:path=value` and `--no-examples`.
- [x] Connections and env wiring. Root files (README, .gitignore), generated `contracts/contracts.json`,
  `example` ownership (recorded in the project lock). A root package workspace is deferred (ADR-0013).
- [x] `clouds-kit dev` and `create --dev`. `nestjs-api` 0.3.0 adds the `dev` script it runs.
- [x] Installs after commit with `pending` and `clouds-kit project install` (ADR-0006 part 4).
- [x] A small **`documents-app` blueprint** (NestJS + Next.js + Flutter + documents) as the proof asset.

**Acceptance** (proof: [VERIFICATION.md](VERIFICATION.md#m3--blueprint-engine-november-21-2026)):
1. [x] Every flag combination of `documents-app` (web + mobile, web only, mobile only) creates a
   project whose `doctor --verify` passes, including the cross-app `contract-compatibility` step
   (`scripts/pilot-blueprint.sh` B1).
2. [x] A non-TTY `create` without choices fails and lists the flags, and `--yes` succeeds (B2).
3. [x] A failure injected into the last app's files rolls back the whole project: no directory, or a
   pre-existing empty one left empty. A crash followed by `kit recover` leaves nothing (B3).
4. [x] Blocked combinations (no client, unsupported framework, a required capability turned off)
   fail before any write (B4, `blueprint.test.ts`).
5. [x] `release` refuses a blueprint that pins an unreleased or `planned` asset (B5, `blueprint.test.ts`).


## M4 — Auth · **In progress** (toolkit 0.5.0, pilot)

- [x] `auth` capability and `auth.http/v1` contract with fixtures: register, login, me, logout.
  Browsers get an httpOnly `SameSite=Lax` cookie and never see a token; native clients ask for a
  bearer token.
- [x] `auth-nestjs` 0.1.0: scrypt hashes, HS256 session tokens (node:crypto, no dependencies), a
  global guard that sets `request.user` (so `documents.scope.ts` works unchanged), `RequireAuth`,
  `CurrentUser`, a git-ignored development user store, and fail-closed `AUTH_SECRET` in production.
- [x] `auth-next` 0.1.0 (headless TanStack Query hooks) and `auth-flutter` 0.1.0 (repository,
  `TokenStore`, `AuthController`, contract tests).
- [x] `flutter-app` 0.2.0 starter: Material 3 theme and an adaptive app shell.
- [x] `documents-next` 0.2.0: optional app-owned page (`--set page=example`).
- [x] `auth-app` blueprint 0.1.0 and the engine's `replaces` flag for examples that replace a
  starter's entry file (never a module file).
- [ ] Database-backed (Kysely) user store and migrations.
- [ ] Organization tenancy (memberships; `user.organizationId`).
- [ ] A reference consumer for the authored modules (ADR-0011) and an existing-app pilot.
- [ ] `scripts/pilot-blueprint.sh` stage for `auth-app`.
