# Clouds Kit — roadmap

Milestones are sequenced by dependency, not by date. A milestone is done only when **every**
acceptance criterion is proven by a command recorded in [VERIFICATION.md](VERIFICATION.md).
Design references: [ARCHITECTURE.md](ARCHITECTURE.md) and [adr/](adr/README.md).

```text
M0 foundation ─▶ M1 project engine ─▶ M2 starters ─▶ M3 blueprint engine ─▶ M4 auth ─▶ M5 booking + Lamat
                                                         │                                  │
                                                         ├─▶ M6 CI presets ─────────────────┤
                                                         └─▶ M7 infra presets (needs CHQ I1)┘
                                                                                             ▼
                                                               M8 framework expansion (Express, React, RN)
Independent tracks:  D1 distribution (needs authorization)   C1 CHQ durable artifacts   I1 clouds pre-deploy job
```

**Why this order:**
- The composition engine (M1, M3) is proven with assets that already work (documents), so engine bugs
  and booking-design bugs never show up at the same time.
- Auth comes before booking because booking scopes reservations by identity, and auth can be
  extracted from proven CHQ/LYMB code.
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

- [x] `.cloudstech/project.json` and `project.lock.json` moved to `schema.ts` as `v1`.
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

## M2 — Framework starters for composition

- `nestjs-api` 0.2.0: config module, CORS origins from env, port from profile.
- New `nextjs-web` and `flutter-app` starters (Flutter is native: `pubspec`, analyzer and tests).
- Profile additions: `server.port`, `server.corsOriginsEnv`, `flutter.apiBaseDefine`.

**Acceptance:**
1. Each starter passes `doctor --verify` straight after `create`.
2. `kit add documents-next` and `kit add documents-flutter` install into the new starters and verify.
3. `flutter analyze` reports zero issues on the generated Flutter app.

## M3 — Blueprint engine (proven with documents)

- `cloudstech.blueprint/v1`, catalog/v2, and `release` support for blueprints, with pins checked.
- `create <blueprint> <name>`: role flags, `--with/--without`, `--yes`, TTY prompts, `--dry-run`,
  `--json`.
- Connections and env wiring. Root workspace files, `contracts/contracts.json`, `example` ownership.
- `clouds-kit dev` and `create --dev`.
- A small **`documents-app` blueprint** (NestJS + Next.js + Flutter + documents) as the proof asset.

**Acceptance:**
1. Every flag combination of `documents-app` creates a project whose `doctor --verify` passes,
   including the cross-app `contract-compatibility` step.
2. A non-TTY `create` without choices fails and lists the flags, and `--yes` succeeds.
3. A failure injected into the last app's files rolls back the whole project (byte-identical). A
   crash followed by `kit recover` leaves nothing.
4. Blocked combinations (no client, unsupported framework) fail before any write.
5. `release` refuses a blueprint that pins an unreleased or `planned` asset.

## M4 — Auth capability

Extracted from CHQ's cookie and bearer model, with LYMB's organization-scoped variant as a
profile-driven option.

**Acceptance:**
1. Contract `auth/v1` fixtures pass in TypeScript and Dart.
2. Login, refresh rotation, replay revocation and logout are proven on real Postgres.
3. Next.js uses httpOnly cookies, and Flutter uses bearer tokens with secure storage.
4. Installed into the M3 project, `doctor --verify` passes. Tenancy comes from the profile and is
   never inferred.

## M5 — Booking capability, booking blueprint, Lamat

This is an authored capability ([ADR-0011](adr/0011-authored-capabilities.md)).

**Acceptance:**
1. Contract `booking/v1` (resources, availability, hold, confirm, cancel, list) has fixtures that pass
   in TypeScript and Dart.
2. On real Postgres:
   - concurrent bookings for one slot produce exactly one confirmation
   - time-zone and cancellation-window rules are tested
3. Modules `booking-nestjs`, `booking-next` and `booking-flutter` each verify in a fresh app.
4. `booking` blueprint 0.1.0 (NestJS / Next.js / Flutter choices only) creates **Lamat** with every
   combination from the brief that uses those frameworks, and every app verifies.
5. Example screens are `example`-owned and unbranded, and Lamat runs locally from its README.
6. `provenance` records Lamat's proving commit.

## M6 — GitHub Actions presets

**Acceptance:**
1. `cloudstech.ci-preset/v1`; `ci add` and `create --ci` generate `clouds-ci-<app>.yml` only for apps
   that exist. A hosted runner's first pull request passes on the M3 and M5 projects. Running that
   proof needs authorization for a sandbox remote.
2. Repeat is a no-op, and an edited workflow on upgrade produces `.kit-new`. A foreign workflow file
   is never touched, and a name clash is a blocker.
3. Permissions default to `contents: read`. The deploy workflow exists only with `options.deploy`, is
   manual, and uses a reviewer-gated environment. The activation checklist is printed and nothing is
   activated.

## M7 — Infrastructure presets

Depends on I1 for pre-deploy migrations. Until then, migrations run at app start.

**Acceptance:**
1. `cloudstech.infra-preset/v1`; `infra add clouds-compose` generates files that pass local checks
   (`docker compose config`, every service on `chq-apps`, no published ports, a healthcheck each).
2. On a disposable Clouds-managed host, with authorization: `clouds deploy` of Lamat is healthy,
   `clouds status` lists every service, and the existing `clouds` commands behave exactly as before.
3. Secrets exist only in the server env file and are never in the repository.

## M8 — Framework expansion

Starters and modules for **Express**, **React** (Vite) and **React Native**; booking, auth and
documents implementations for each; a `react-native` verification profile; client-only capabilities
`haptics` (Flutter and React Native) and `notifications`.

**Acceptance:** every remaining combination from the brief (for example
`--backend express --web react --mobile react-native`) creates a project that verifies.
`kit add haptics --target apps/mobile` works for both mobile frameworks.

---

## Independent tracks

### D1 — Distribution *(requires separate authorization)*
- Hosted private remote and signed tags. Teams pin `--catalog git+https://…#vX.Y.Z`.
- **Acceptance:** pilot stage G passes against the hosted remote over HTTPS, and a tampered artifact
  fails its checksum.

### C1 — CHQ durable coding artifacts *(CHQ repository)*
[ARCHITECTURE §12](ARCHITECTURE.md#12-chq-integration-and-storage-domains), [ADR-0009](adr/0009-storage-domains.md).

**Acceptance:**
1. The patch and manifest land on a mounted persistent volume.
2. They are uploaded to a private, dedicated R2 bucket with write-only credentials, verified by size
   and checksum.
3. Location and checksum are recorded on the delegation by an orchestrator migration.
4. An injected upload failure keeps the local files and marks the delegation for retry. The retry
   succeeds from those files.

### I1 — `clouds` pre-deploy job *(CHQ infrastructure tooling)*
**Acceptance:** `clouds deploy` can run a declared one-shot service, such as migrations, before
switching routes. A failure leaves the previous version serving, and existing projects without the
declaration behave exactly as before.
