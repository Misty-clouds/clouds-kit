---
inclusion: always
---

# Quick Reference Card

## First Things First

1. **Read AGENTS.md** - Rules and boundaries
2. **Check status labels** - Only use what **Works**
3. **Run checks before committing** - `pnpm typecheck && pnpm test && pnpm release:check`

## Critical Don'ts

❌ Import a specific application's packages (T1)
❌ Hard-code tenancy, audit, design systems (T2)
❌ Import `schema-draft.ts` in production code
❌ Use unimplemented commands (ci, infra, app)
❌ Edit `releases/**` by hand (T4)
❌ Guess tenancy or presets (T10)
❌ Put logic in blueprints (T7)
❌ Skip verification checks

## What Works (v0.4.0)

**Commands:**
- `create nestjs-api|nextjs-web|flutter-app|documents-app`
- `kit list|info|add|upgrade|recover`
- `skills list|install`
- `profile init|show`
- `project init|show|sync|install`
- `dev`, `doctor [--verify]`, `release [--check]`

**Assets:**
- Starters: nestjs-api, nextjs-web, flutter-app
- Capability: documents (3 modules)
- Blueprint: documents-app

## File Ownership

- `generated` - Toolkit owns, replaced on upgrade
- `scaffold` - App owns, never replaced
- `example` - Optional, app owns

## Verification Checklist

```bash
# Always
pnpm typecheck && pnpm test
pnpm release:check

# Then by change type
pnpm release && scripts/pilot.sh "$(mktemp -d)"                    # module/starter/skill
scripts/pilot-project.sh "$(mktemp -d)"                            # engine/workspace
scripts/pilot-blueprint.sh "$(mktemp -d)"                          # blueprint
scripts/pilot-existing.sh <app> "$(mktemp -d)" <db-url>            # existing app impact
```

## Key File Locations

- Rules: `AGENTS.md`
- Workflow: `CONTRIBUTING.md`
- Design: `docs/ARCHITECTURE.md`
- Status: `README.md` (table)
- Decisions: `docs/adr/`
- Schemas: `packages/kit/src/schema.ts` (Works), `schema-draft.ts` (Draft only)

## Common Patterns

**Add capability to multi-app:**
```bash
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web
```

**Create blueprint project (agents must use flags):**
```bash
clouds-kit create documents-app myapp --backend nestjs --web nextjs --mobile flutter
# or --yes to accept all defaults
```

**Initialize existing app:**
```bash
clouds-kit profile init --set tenancy.mode=single
clouds-kit kit add documents-nestjs
```

## Need More Detail?

- Project overview → `project-overview.md`
- Boundaries → `boundaries-and-rules.md`
- Commands → `common-commands.md`
- Testing → `testing-and-verification.md`
- Architecture → `engine-architecture.md`
