# Kiro Configuration for Clouds Kit

This directory contains Kiro-specific configuration to help the AI assistant work better with this project.

## Steering Files

Steering files provide context and rules to Kiro when working on this codebase:

- **always included** (loaded automatically on every interaction):
  - `project-overview.md` - Project overview and key concepts
  - `boundaries-and-rules.md` - Critical boundaries that must never be crossed (T1-T11)
  - `development-workflow.md` - How to make changes and what checks to run
  - `status-labels.md` - What features work vs. what's planned
  - `testing-and-verification.md` - Required verification steps
  - `common-commands.md` - Quick command reference
  - `quick-reference.md` - Quick reference card

- **conditionally included** (loaded when matching files are opened):
  - `file-organization.md` - Loaded when working with capability files
  - `blueprint-structure.md` - Loaded when working with blueprint files
  - `engine-architecture.md` - Loaded when working with engine code

## Key References

Steering files reference the authoritative project documentation:
- `AGENTS.md` - Rules every change must follow
- `CONTRIBUTING.md` - How to add assets and version them
- `docs/ARCHITECTURE.md` - System design
- `docs/adr/` - Architectural decisions

## File References

Steering files use `#[[file:FILENAME]]` syntax to reference project files. This allows Kiro to pull in relevant documentation when needed.

## Modifying Steering

To add or update steering files:
1. Create/edit markdown files in `.kiro/steering/`
2. Add front-matter with `inclusion:` setting:
   - `always` - Included in every interaction
   - `fileMatch` - Included when pattern matches (add `fileMatchPattern`)
   - `manual` - Only when user explicitly references it
   - `auto` - Automatically loaded when relevant (add `name` and `description`)

## Purpose

These steering files help Kiro:
- Understand project boundaries and rules (especially T1-T11)
- Know what features work vs. what's planned
- Follow proper development workflow
- Run appropriate verification checks
- Navigate the codebase structure
- Make changes consistent with project standards
