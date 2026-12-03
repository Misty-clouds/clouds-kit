# ADR-0002 — Project records beside per-app records

Status: Accepted · 2026-11-19 · implemented as `v1` in M1; one consequence refined by [ADR-0012](0012-project-aware-app-commands.md)

## Context
`profile.json` and `kit.lock.json` live in each app (`findProjectRoot` finds the nearest profile).
That is proven in the pilot, including an existing production monorepo. A multi-app project also needs a record of:

- which apps exist and their roles
- how they connect
- which blueprint and presets were used
- the root-level files those presets wrote

## Decision
Add two files at the project root:

- **`.cloudskit/project.json`** — the team's intent: apps, roles, paths, frameworks, dev ports,
  capabilities, connections, selected presets. The team owns it (like `profile.json`).
- **`.cloudskit/project.lock.json`** — the toolkit's resolution: toolkit version, catalog source and
  checksum, blueprint, starter and preset versions with checksums, the contract map, root-level file
  records, and pending post-commit steps. The toolkit owns it.

Per-app profiles and locks are **unchanged** and stay authoritative for each app's modules and files.
The project lock *points to* each app lock and never copies module versions.

## Consequences
- `kit add --cwd apps/api` keeps working with no knowledge of the project. Single-app projects never
  need `project.json`.
- `doctor` at the root must reconcile both levels and report disagreements, for example an app lock
  with a module whose contract no longer matches its consumers.
- Existing multi-app repos can adopt the project level later with `project init` (proposed),
  without changing anything already installed.

## Alternatives considered
- **One lock for everything.** It would break per-app independence and every existing lock.
- **No project level** (derive it from the app locks). There would be no place to record connections,
  presets or root files.
