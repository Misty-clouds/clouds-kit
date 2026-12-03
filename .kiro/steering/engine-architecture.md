---
inclusion: fileMatch
fileMatchPattern: '**/packages/kit/src/**/*'
---

# Engine Architecture

The toolkit engine lives in `packages/kit/src/`. When working on engine code, understand these key modules:

## Core Modules

### schema.ts
**v1 formats that work in production**
- `cloudstech.capability/v1`
- `cloudstech.module/v1`
- `cloudstech.starter/v1`
- `cloudstech.blueprint/v1` (since M3)
- `cloudstech.skill/v1`
- Project manifest and lock formats
- Zod schemas for validation

❌ **NEVER** import `schema-draft.ts` in engine code
✅ Only production formats from `schema.ts`

### schema-draft.ts
**v1alpha1 drafts - DO NOT USE in production**
- CI presets (planned M6)
- Infrastructure presets (planned M7)
- Illustrative booking blueprint
- Only for tests and examples

### workspace.ts
**Project-level operations**
- Multi-app discovery (`inspectProject`)
- `--target` app resolution
- Project lock derivation
- Root journal management
- Root `doctor` and `kit recover`

Key functions:
- `inspectProject()` - Detect apps by framework
- `deriveProjectLock()` - Create project.lock.json
- `resolveTarget()` - Resolve --target flag

### compose.ts
**Blueprint selection and resolution**
- `resolveComposition()` - Select starters/modules based on flags
- Role selection (--backend, --web, --mobile)
- Capability filtering (--with, --without)
- Framework matching

This is the **live** composition resolver (Works).

### blueprint.ts
**Multi-app project creation**
- Staging build from blueprint
- One-transaction journal
- Root and per-app files
- Installs after commit
- `create <blueprint>` command

Since M3: fully implemented and proven.

### contracts.ts
**Contract compatibility checking**
- Generates `contracts/contracts.json`
- Validates client/server contract versions
- Checks compatibility across apps

### dev.ts
**Development environment wiring**
- Each app's dev command
- PORT environment wiring
- API base URL configuration
- CORS origins setup
- `clouds-kit dev` command

### cli.ts
**Command-line interface**
- All command definitions
- Argument parsing
- Help text
- Entry point

Only commands in this file actually exist.

## File Operations

### install.ts
**Module installation engine**
- File staging and planning
- Patch application (narrow, idempotent edits)
- Journal recording
- Transaction commit
- Dependency installation

Patch kinds added only when safe. Otherwise, prints manual steps.

### verify.ts
**Verification profiles**
- Framework-specific verification commands
- `doctor --verify` execution
- Result recording in `.cloudstech/verification.json`

Profiles:
- Node: `typecheck`, `test`, `build`
- Flutter: `analyze`, `test`, `build_runner`
- React Native: (needs custom profile)

### release.ts
**Immutable artifact creation**
- Build releases from source
- Generate catalog
- Validate release criteria
- SHA256SUMS
- `release` and `release:check` commands

Maintainer tool - enforces immutability.

## Key Patterns

### Framework Detection

Add to `inspectProject()` in `workspace.ts`:
```typescript
// Most specific framework wins
if (hasFile('package.json')) {
  const pkg = JSON.parse(readFile('package.json'))
  if (pkg.dependencies?.['next']) return 'nextjs'
  if (pkg.dependencies?.['react']) return 'react'
}
```

Order matters: Next.js must win over React.

### Patch Safety

In `install.ts`, only add patches when:
- Narrow scope (one line or block)
- Idempotent (safe to apply multiple times)
- Verifiable result

Otherwise, generate manual steps for user.

### Profile Reading

Apps read conventions from profile:
```typescript
const tenancy = profile.tenancy?.mode // never guessed
const port = profile.server?.port || 3000
```

Never hard-code these in modules.

## Testing

### Scenario Tests
In `*.test.ts` files:
- Project discovery
- Install/upgrade/recover scenarios
- Blueprint composition
- Contract compatibility
- Schema validation

### Pilot Scripts
End-to-end proofs:
- `scripts/pilot.sh` - Fresh app
- `scripts/pilot-project.sh` - Multi-app
- `scripts/pilot-blueprint.sh` - Blueprint create
- `scripts/pilot-existing-chq.sh` - Existing app upgrade

## TypeScript Requirements (T5)

✅ All engine code in TypeScript
✅ Explicit types for public APIs
✅ Zod schemas for all formats
❌ No Python or shell logic in engine
❌ No bash scripts as product code

## Version Bumping

When changing engine behavior:
- Bump `packages/kit` version in `package.json`
- Update `KIT_VERSION` constant
- Add scenario tests in `install.test.ts`
- Run full pilot proof

#[[file:docs/ARCHITECTURE.md]]
#[[file:AGENTS.md]]
