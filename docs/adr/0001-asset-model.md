# ADR-0001 — Asset model: compose, don't contain

Status: Accepted · 2026-11-19

## Context
The pilot had three asset kinds: starters, capability modules, and skills. The product direction
adds application blueprints, CI presets and infrastructure presets. The risk is that blueprints
become a second home for functionality. For example, booking logic could get copied into a
"booking app template" that drifts from the booking capability.

## Decision
There are eight asset kinds: framework starter, capability, framework integration (module),
application blueprint, project profile, CI preset, infrastructure preset, and agent skill (see
[ARCHITECTURE §2](../ARCHITECTURE.md#2-asset-model)). Each kind has one responsibility.

- **Blueprints compose released assets by pinned reference.** They own only:
  - composition files (workspace, root README, `contracts/contracts.json`)
  - connections and environment declarations
  - cross-app verification
  - optional example screens

  They never contain capability logic.
- Starters and modules stay independently installable. Anything a blueprint does to an app must be
  reproducible with `create <starter>` plus `kit add <module>` and the same options.
- Presentation is separate from functionality. Reusable behavior lives in capabilities. Screens are
  optional `example` files the team owns.

## Consequences
- Fixing booking means releasing a new `booking-*` module, then a blueprint version that pins it.
  Existing projects upgrade the module directly, without touching the blueprint.
- The project profile stays per app. A new *project manifest* holds the multi-app view (ADR-0002).

## Alternatives considered
- **Blueprints as full app templates** (copy a finished app). This is faster to build first, but
  every capability fix would have to be made twice, and per-file ownership would be lost.

## Revisit when
A blueprint needs logic no capability can reasonably own. That would argue for a new capability,
not for blueprint code.
