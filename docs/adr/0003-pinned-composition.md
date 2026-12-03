# ADR-0003 — Blueprints pin exact versions

Status: Accepted · 2026-11-19 · implemented in M3 (`cloudskit.blueprint/v1`, release pin checks, [ADR-0013](0013-blueprint-engine.md))

## Context
Modules accept ranges for framework compatibility, but a composition must be reproducible:
`create booking bookly` today and in six months, from the same blueprint version, should produce
the same files.

## Decision
- Blueprints reference starters, modules and presets as `<id>@<exact version>`. The schema rejects
  ranges.
- `release` refuses a blueprint that references an unreleased version, or any asset whose `status` is
  `illustrative` or `planned`.
- The project lock records each resolved asset with its artifact checksum, plus the catalog source,
  ref and checksum.
- A new module version reaches new projects through a new blueprint version. Existing projects
  upgrade modules directly (`kit upgrade`) along declared paths.

## Consequences
- Blueprint releases are frequent and cheap. That's fine, because they're small JSON artifacts.
- No dependency solver is needed. Compatibility is checked once, when the blueprint is released, and
  again by the normal per-app plan at creation time.

## Revisit when
The number of blueprint versions created only to bump a pin becomes a burden. A release-time "bump
pins" helper is the expected answer, not ranges.
