---
inclusion: always
---

# Clouds Kit Project Overview

This is **Clouds Kit**, a reusable development toolkit for Cloudstech applications. It creates applications from versioned starters, installs features (capability modules), and records exactly what it wrote.

## Key Concepts

- **Starters**: Project templates (nestjs-api, nextjs-web, flutter-app)
- **Capabilities**: Reusable features that can be installed (e.g., documents)
- **Modules**: Framework-specific implementations of capabilities
- **Blueprints**: Compose multiple apps with capabilities (e.g., documents-app)
- **Skills**: Portable agent skills for specific frameworks

## Current Status

Toolkit 0.4.0 (pilot). Local repository only.

**What Works:**
- Starters: nestjs-api, nextjs-web, flutter-app
- Capabilities: documents and auth (NestJS, Next.js, Flutter)
- Multi-app repositories and projects
- Blueprints: documents-app, auth-app

**What Doesn't Exist Yet:**
- CI presets (Draft)
- Infrastructure presets (Draft)  
- booking capability (Planned); auth organizations and database-backed users (Planned)
- Express, React, React Native starters (Planned)

## Important Files

- `AGENTS.md` - Rules and boundaries (READ THIS FIRST)
- `CONTRIBUTING.md` - How to add assets and what to version
- `docs/ARCHITECTURE.md` - Authoritative design
- `packages/kit/src/schema.ts` - v1 formats that work
- `packages/kit/src/schema-draft.ts` - Draft formats (DO NOT USE in code)

## Available Commands (Works)

```bash
clouds-kit create <starter|blueprint> <name>
clouds-kit kit list|info|add|upgrade|recover
clouds-kit skills list|install
clouds-kit profile init|show
clouds-kit project init|show|sync|install
clouds-kit dev
clouds-kit doctor [--verify]
clouds-kit release [--check]
```

#[[file:AGENTS.md]]
