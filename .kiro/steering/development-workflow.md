---
inclusion: always
---

# Development Workflow

## Setup

```bash
pnpm install && pnpm build
alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"
```

Requirements: Node ≥20.19, pnpm 10, Flutter 3.44+, Docker (for some tests)

## Before Making Changes

1. **Identify what you're changing** (see table in CONTRIBUTING.md)
2. **Bump the version** of everything affected
3. **Read the existing code** before proposing changes
4. **Follow the ownership model**: `generated` files are replaced by upgrades; customizable code goes in `scaffold` files

## Always Run These Checks

```bash
pnpm typecheck && pnpm test
pnpm release:check
```

## Change-Specific Checks

| Change Type | Additional Commands |
|-------------|---------------------|
| Engine, module, starter, skill | `pnpm release` then `scripts/pilot.sh "$(mktemp -d)"` |
| Starter | `pnpm release` then `scripts/pilot-starters.sh "$(mktemp -d)"` |
| Project level | `scripts/pilot-project.sh "$(mktemp -d)"` |
| Blueprint | `pnpm release` then `scripts/pilot-blueprint.sh "$(mktemp -d)"` |
| Runtime package with persistence | `DOCUMENTS_TEST_DATABASE_URL=postgres://…/disposable pnpm --filter @cloudstech/documents-core test` |
| Module for existing apps | `scripts/pilot-existing-chq.sh` |
| Flutter module | `flutter analyze && flutter test` in pilot app |

## What to Version

| Changed | Bump |
|---------|------|
| Module's `module.json` or `files/` | That module + add `upgrades` |
| Runtime package | Package + every module shipping it |
| Wire contract | Contract major + package + every module (major) |
| Starter | That starter |
| Skill | `version:` in `SKILL.md` |
| Blueprint | That blueprint |
| Engine (`packages/kit/src`) | `packages/kit` version |

## Adding New Assets

### Capability
1. `capabilities/<id>/capability.json`
2. `contract/fixtures/*.json` (request/response examples)
3. Optional `packages/<id>-core` (framework-free logic)
4. One module per framework

### Module
- In `capabilities/<id>/modules/<id>-<framework>/`
- `module.json` + `files/`
- Toolkit-owned = `generated`, customizable = `scaffold`
- Must pass shared fixtures + starter + existing app tests

### Starter  
- In `starters/<id>/`
- `starter.json` + `files/`
- Must pass `clouds-kit doctor --verify` immediately after create

### Blueprint
- In `blueprints/<id>/`
- `blueprint.json` + `files/`
- Composes only released assets at exact versions
- Root templates + example files

### Skill
- In `skills/<name>/`
- `SKILL.md` with name, description, version, frameworks
- `references/` and `agents/` directories

## Documentation Rules

- Label everything: **Works**, **Draft**, **Proposed**, or **Future**
- Never show proposed commands as if they work
- Keep README.md short
- Create ADRs for decisions future contributors might undo

## Commit Rules

- Commit only reviewed, verified work
- Never commit without running required checks
- Record verification results in `docs/VERIFICATION.md`
- Never push, tag, or publish without owner authorization

#[[file:CONTRIBUTING.md]]
#[[file:AGENTS.md]]
