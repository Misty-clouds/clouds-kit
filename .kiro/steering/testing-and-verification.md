---
inclusion: always
---

# Testing and Verification

## Definition of Done - Required Checks

Every change must pass these before committing:

```bash
pnpm typecheck && pnpm test          # Engine scenarios, draft schemas, capability tests
pnpm release:check                   # Catalog and released artifacts match source
```

## Change-Specific Verification

### Engine, Module, Starter, or Skill Changes
```bash
pnpm release
scripts/pilot.sh "$(mktemp -d)"      # Fresh app proof through CLI
```

### Starter Changes
```bash
pnpm release
scripts/pilot-starters.sh "$(mktemp -d)"
scripts/pilot.sh "$(mktemp -d)"      # For nestjs-api
```

### Project-Level Changes
```bash
scripts/pilot-project.sh "$(mktemp -d)"
# Tests NestJS + Next.js + Flutter (needs Flutter installed)
```

### Blueprint Changes
```bash
pnpm release
scripts/pilot-blueprint.sh "$(mktemp -d)"
# Tests all flag combinations, rollback, crash recovery, needs Flutter and ports 4310-4311
```

### Runtime Package with Persistence
```bash
DOCUMENTS_TEST_DATABASE_URL=postgres://user:pass@localhost/disposable \
  pnpm --filter @cloudskit/documents-core test
# Use a disposable database!
```

### Module Used by Existing Apps
```bash
DB_PACKAGE=<db package> scripts/pilot-existing.sh <app checkout> "$(mktemp -d)" <disposable database URL>
# Requires an existing app checkout and a disposable Postgres database
```

### Flutter Module Changes
```bash
flutter analyze   # Zero new issues required
flutter test      # In a pilot app
```

### Documentation Changes
- All relative links must resolve
- Commands shown must exist in `packages/kit/src/cli.ts`
- Status labels must be accurate

### Draft Schema or Examples
```bash
pnpm --filter @cloudskit/clouds-kit test
# Covers schema-draft.test.ts
```

## Recording Results

After verification:
1. Record new proofs in `docs/VERIFICATION.md`
2. Include both successes and failures
3. Document anything not verified

## Verification Profiles

Modules declare verification in `module.json`:
- `verify`: Commands to run (typecheck, test, build)
- `provenance`: Contract tests and other proofs
- `assertions`: Expected outcomes

The `doctor --verify` command runs these for:
- Single apps
- Every app in multi-app projects (from root)
- Project-level integrity checks

## Test Patterns

### Scenario Tests
Location: `packages/kit/src/*.test.ts`
- Project discovery and workspace operations
- Install, upgrade, and recovery scenarios
- Blueprint composition and selection
- Contract compatibility checks

### Contract Tests
Every module tests against canonical fixtures in `capabilities/<id>/contract/fixtures/`:
- Request/response examples
- Zod validation (TypeScript)
- Dart model validation (Flutter)

### End-to-End Proofs
Pilot scripts prove complete workflows:
- Fresh app creation → install → verify
- Multi-app project → add capabilities → verify
- Blueprint create → all flag combinations → verify
- Existing app → upgrade → verify

## Never

❌ Describe unverified work as done
❌ Skip verification because "it's just docs"
❌ Commit without passing required checks
❌ Push or publish without owner authorization

#[[file:CONTRIBUTING.md]]
#[[file:docs/VERIFICATION.md]]
