# Illustrative examples

> **ILLUSTRATIVE — not released, not installable.** Nothing here is in `catalog/catalog.json`, and
> no command reads these files. They show the proposed `v1alpha1` formats from
> [MANIFESTS.md](../MANIFESTS.md) with realistic content.

| File | Format | Shows |
| --- | --- | --- |
| [booking.blueprint.json](booking.blueprint.json) | blueprint | Booking with NestJS/Express, Next.js/React, Flutter/React Native choices; booking and auth required; notifications and haptics optional. |
| [github-actions-standard.ci-preset.json](github-actions-standard.ci-preset.json) | CI preset | Per-app checks and builds, image release preparation with a justified `packages: write`, and an approval-gated manual deploy. |
| [clouds-compose.infra-preset.json](clouds-compose.infra-preset.json) | infrastructure preset | Generation for CHQ's existing `clouds deploy` contract, and the missing pre-deploy migration feature. |
| [lamat.project.json](lamat.project.json) | project manifest | What `create booking lamat --backend nestjs --web nextjs --mobile flutter --ci … --infra …` records. |
| [lamat.project.lock.json](lamat.project.lock.json) | project lock | The resolved versions, the contract map and root-level files. Checksums are zero placeholders. |

All starters and modules referenced here are **planned**. `packages/kit/src/schema-draft.test.ts`
checks that:

- every file parses against its draft schema and starts its `$comment` with `ILLUSTRATIVE`
- `resolveComposition` reproduces `lamat.project.json` and handles each `create` variant from the brief
- the lock agrees with the blueprint and the manifest
- no illustrative id is released

When an asset kind is implemented, its real source moves to `blueprints/` or `presets/` and is
released normally. The example here stays only if it remains useful as documentation.
