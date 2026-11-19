# ADR-0012 — Project-aware app commands (M1 implementation)

Status: Accepted · 2026-11-19 · refines [ADR-0002](0002-project-records.md), implements parts of
[ADR-0004](0004-command-design.md) and [ADR-0006](0006-multi-app-transactions.md)

## Context
M1 made the project records real (`cloudstech.project/v1`, `cloudstech.project-lock/v1`) and added
`project init|show|sync`, `--target`, and `kit add <capability>`. Building it forced choices the
earlier ADRs left open, and one that changes an ADR-0002 consequence.

## Decision
1. **An app listed in `project.json` is always changed at project level.** This applies whether the
   app is chosen with `--target` or reached with `--cwd`/the working directory. Its `kit add|upgrade`
   runs under the **project-root journal**, and refreshes `project.lock.json` in the same transaction.
   Apps not listed (and every app in a repository without `project.json`) behave exactly as before.
   *This refines ADR-0002*, which said `kit add --cwd apps/api` would work "with no knowledge of the
   project". It still works, but now keeps the project lock true instead of letting it drift.
2. **Both levels are checked.** App-level commands refuse while the project root has a journal.
   Project-level commands refuse while the root or any listed app has one. `kit recover` restores
   every journal reachable from where it runs: the nearest app, the project root, and every listed app.
3. **Discovery is factual and reviewable.** `project init` lists directories below the root (depth ≤ 3,
   never inside `node_modules`, build output, hidden folders, or another app) whose `package.json` or
   `pubspec.yaml` names a supported framework. The most specific framework wins (Next.js over React,
   NestJS over Express, React Native over React). The role follows the framework. `--app name=path`
   replaces discovery entirely. Tenancy is never inferred: apps without a profile are listed with the
   exact `profile init` command to run. The root itself cannot be an app, and apps cannot nest.
4. **Capability resolution never guesses.** `kit add <capability>` picks the one module whose
   framework equals the target app's framework (from `project.json`, else detected). None is a
   blocker that lists the implementations. Several require `--module`. There is no interactive
   prompt yet. `kit upgrade <capability>` resolves to the module already installed in that app.
5. **The contract map is derived, not authored.** For each installed module, the catalog's capability
   contract id is recorded with the module each app pins. Until modules declare provides/consumes
   (ADR-0010), the first backend-role app is the provider and the others are consumers. `doctor` warns
   when a contract has consumers but no provider. That is fine when an external API provides it.
6. **The project lock is rewritten only when apps or contracts change.** Timestamps and the catalog
   checksum alone never cause a write, so repeated operations stay byte-for-byte no-ops.
   `project sync` re-derives it after hand edits. `doctor` at the root reports a stale lock.
7. **`--target` selects an app everywhere.** `skills install --target` is deprecated in favour of
   `--dir`. It still works and prints a warning, and a later version gives it the app meaning.

## Consequences
- A crash in any listed app leaves exactly one journal, at the root (proven by pilot stage P5).
- Commands run at a project root without `--target` fail with the list of apps rather than acting on
  the root.
- `blueprint`, `presets`, `files` and `pending` exist in the v1 lock but stay `null`/empty until
  M3, M6 and M7 write them. `doctor` warns if a hand-written `project.json` sets them early.

## Alternatives considered
- **Project awareness only with `--target`.** Rejected: `--cwd` changes would silently stale the
  project lock, and crash recovery would depend on which flag was used.
- **Prompt on ambiguity.** Deferred to M3 with the rest of the TTY prompting rules (ADR-0004).
  Failing with the choices is correct for agents and CI, which never have a TTY.
- **Infer roles from directory names** (`apps/api` → backend). Rejected: names are conventions, and
  frameworks are facts.
