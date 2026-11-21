# ADR-0006 — Multi-app operations: plan everything, one journal, installs after commit

Status: Accepted · 2026-11-19 · parts 2–3 implemented in M1 ([ADR-0012](0012-project-aware-app-commands.md)); parts 1 and 4 in M3 ([ADR-0013](0013-blueprint-engine.md), which plans in a staging directory rather than in memory)

## Context
The journal gives each app atomicity and crash recovery (pilot stages D and F). A blueprint
creates several apps plus root files. Without coordination, a failure in the third app would leave
two half-configured apps behind.

## Decision
1. **Plan every app before any write.** All starters are rendered in memory, every module is planned
   against them, and root files are planned. Blockers from every app are reported together, and any
   blocker stops the operation.
2. **One journal at the project root** covers every path in every app (all of them are inside the
   root). Failure rolls back everything. A killed process leaves the journal, and `kit recover` at
   the root restores the whole composition.
3. **Commands check both levels.** Any command run in an app also refuses while a project-root
   journal exists, and the reverse.
4. **Dependency installs run after commit** (`pnpm install`, `flutter pub get`). They are not
   transactional. A failure is recorded in `project.lock.json → pending` and reported by `doctor`.
   Re-running clears it, so files are never rolled back because a registry was unreachable.

## Consequences
- A blueprint create is all-or-nothing at the file level.
- Journals hold the original bytes of every touched file, including newly created apps. That is
  bounded by text-only artifacts.

## Alternatives considered
- One journal per app, created in sequence. Partial projects would be possible, and recovery would
  need cross-journal ordering.
- Rolling back on install failure. That would discard correct files because of a network failure.
