---
inclusion: always
---

# Status Labels - Know What's Real

CRITICAL: Always check status before using any feature or command.

## Status Definitions

### **Works**
- Implemented and proven with tests
- Safe to use in code and documentation
- Commands actually exist and run

### **Draft**  
- Tested schema or function exists
- NO command uses it yet
- In `schema-draft.ts` (DO NOT import in production code)

### **Proposed**
- Designed interface only
- Not built yet
- Never document as if it works

### **Future**
- Direction only
- No implementation

## What Works Today (0.4.0)

### Commands
✅ `create <starter|blueprint>`
✅ `kit list|info|add|upgrade|recover`
✅ `skills list|install`
✅ `profile init|show`
✅ `project init|show|sync|install`
✅ `dev`
✅ `doctor [--verify]`
✅ `release [--check]`

### Assets
✅ Starters: `nestjs-api`, `nextjs-web`, `flutter-app`
✅ Capabilities: `documents` and `auth` (NestJS, Next.js, Flutter modules)
✅ Blueprints: `documents-app`, `auth-app`
✅ Multi-app projects with `project.json`

## What Does NOT Exist

❌ `app` command (not implemented)
❌ `ci` command (not implemented)
❌ `infra` command (not implemented)
❌ `create --ci` flag (not implemented)
❌ `create --infra` flag (not implemented)
❌ CI presets (Draft only - in `schema-draft.ts`)
❌ Infrastructure presets (Draft only - in `schema-draft.ts`)
❌ `auth` organization tenancy and database-backed user store (Planned - M4)
❌ `booking` capability (Planned - M5)
❌ Express, React, React Native starters (Planned - M8)

## Critical Rules

1. **Never import `schema-draft.ts` in production code** - only in tests
2. **Never tell users Draft/Proposed features work**
3. **Never write skills using unimplemented commands**
4. **Always pass role flags or `--yes` to `create <blueprint>`** - agents never rely on TTY prompts for unimplemented workflows

## Where to Check Status

- This file (quick reference)
- README.md (status table)
- docs/ARCHITECTURE.md (detailed status per section)
- docs/ROADMAP.md (what's planned and when)

#[[file:README.md]]
#[[file:AGENTS.md]]
