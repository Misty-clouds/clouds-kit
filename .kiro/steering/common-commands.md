---
inclusion: always
---

# Common Commands Reference

Quick reference for working with Clouds Kit. All commands use the `clouds-kit` CLI.

## Development Setup

```bash
# Install and build
pnpm install && pnpm build

# Create alias for local testing
alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"
```

## Discovery

```bash
# List all available assets
clouds-kit kit list

# Get info about specific capability/module
clouds-kit kit info documents-nestjs
clouds-kit kit info documents

# List available skills
clouds-kit skills list
```

## Creating Projects

### Single App from Starter

```bash
# Create NestJS API
clouds-kit create nestjs-api ../my-api --pm npm

# Create Next.js web app
clouds-kit create nextjs-web ../my-web --pm pnpm

# Create Flutter app
clouds-kit create flutter-app ../my-mobile

# With profile overrides
clouds-kit create nestjs-api ../my-api --set server.port=4000
```

### Multi-App from Blueprint

```bash
# Interactive (with TTY)
clouds-kit create documents-app myproject

# With explicit flags (required for agents)
clouds-kit create documents-app myproject \
  --backend nestjs \
  --web nextjs \
  --mobile flutter

# Skip optional choices
clouds-kit create documents-app myproject \
  --backend nestjs \
  --web none \
  --mobile none

# Accept all defaults
clouds-kit create documents-app myproject --yes

# Preview without writing
clouds-kit create documents-app myproject --yes --dry-run
```

## Working with Capabilities

```bash
# In single app
cd my-api
clouds-kit kit add documents-nestjs

# Preview first
clouds-kit kit add documents-nestjs --dry-run

# With options
clouds-kit kit add documents-nestjs --set option=value

# In multi-app project (from root)
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web

# Upgrade
clouds-kit kit upgrade documents-nestjs --to ^2.0.0

# Recover from interrupted operation
clouds-kit kit recover
```

## Multi-App Projects

```bash
# Initialize project tracking
clouds-kit project init

# Or manually specify apps
clouds-kit project init --app api=apps/api --app web=apps/web

# Show project structure
clouds-kit project show

# Re-derive locks and contracts
clouds-kit project sync

# Re-run pending installs
clouds-kit project install
clouds-kit project install --all
```

## Profiles

```bash
# Initialize app profile (required for existing apps)
clouds-kit profile init --set tenancy.mode=single

# Or for organization tenancy
clouds-kit profile init --set tenancy.mode=organization

# Show current profile
clouds-kit profile show

# In multi-app, specify directory
clouds-kit profile init --cwd apps/web --set tenancy.mode=single
```

## Development

```bash
# Run all apps with wired configuration (from project root)
clouds-kit dev

# Run specific apps only
clouds-kit dev --only api,web

# Print configuration without running
clouds-kit dev --print
```

## Skills

```bash
# Install framework-matched skills
clouds-kit skills install

# Install specific skills
clouds-kit skills install clouds-kit documents-integration

# Custom directory
clouds-kit skills install --dir .agents/custom
```

## Verification

```bash
# Check integrity
clouds-kit doctor

# Full verification (typecheck, test, build)
clouds-kit doctor --verify

# In multi-app project (from root)
clouds-kit doctor --verify  # Runs for all apps
```

## Maintenance (Maintainers Only)

```bash
# Build release artifacts
pnpm release

# Check artifacts match source (CI)
pnpm release:check

# Run typecheck and tests
pnpm typecheck && pnpm test
```

## Catalog Source

Override catalog location:

```bash
# Environment variable
export CLOUDS_KIT_CATALOG=/path/to/catalog

# Or with git URL
export CLOUDS_KIT_CATALOG=git+https://github.com/org/repo#main

# Or per-command
clouds-kit kit list --catalog /path/to/catalog
```

Default: uses local checkout

## Common Flags

- `--dry-run` - Preview without writing
- `--json` - JSON output for scripting
- `--yes` - Accept all defaults/prompts
- `--target <app>` - Specify app in multi-app project
- `--set key=value` - Override profile/options
- `--pm <npm|pnpm|yarn>` - Package manager choice
- `--no-install` - Skip dependency installation
- `--dev` - Use development versions (blueprints)

#[[file:README.md]]
