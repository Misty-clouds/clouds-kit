# ADR-0005 — Ownership extensions: examples, workflows, infrastructure

Status: Accepted for `example` ownership (M3, [ADR-0013](0013-blueprint-engine.md): recorded in `project.lock.json`); workflows and infrastructure remain proposed · 2026-11-19

## Context
The pilot's ownership model works: `generated` (toolkit), `scaffold` (app), `migration`
(immutable), and `starter` (one-time copy). Blueprints add starter screens, which are application
presentation, not reusable functionality. Presets add workflow and deployment files that teams
customize.

## Decision
- Add **`example`** ownership. The app owns the file from creation. It is never upgraded, never
  reported as drift, and safe to delete. Starter screens are the only use today. They are unbranded
  and built with the app's design skill or guidelines when present.
- **Workflows** are whole files named `.github/workflows/clouds-*.yml`, owned as `generated`, and
  recorded in the project lock. The toolkit never edits or overwrites a workflow it did not write.
  Team changes belong in preset options, or in separate team-owned workflows.
- **Infrastructure:** `clouds.yaml`, the Compose file and `server.env.example` are `generated`.
  Dockerfiles are `scaffold`.
- **No merge markers or managed regions inside files.** An edited generated file gets
  `<file>.kit-new` on upgrade, exactly as module files do today.

## Consequences
- Upgrades stay byte-predictable, and there is one conflict mechanism to learn.
- Teams that heavily customize a generated workflow should copy it to a team-owned file and remove
  the generated one. `doctor` reports that removal as `keep-removed`, not as an error.

## Alternatives considered
- **Marked regions** (`# >>> clouds-kit`), merged on upgrade. They are fragile in YAML, and the
  toolkit would have to parse team edits.
- **Making examples `scaffold`.** That loses the signal that the files are presentation and can be
  deleted, and makes their intent unclear in reports.
