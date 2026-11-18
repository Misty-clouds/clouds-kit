# ADR-0010 — Contracts ship with capabilities; projects record the map

Status: Proposed · 2026-11-19

## Context
The pilot proves one capability contract (`documents/v1`). Its Zod schemas live in a runtime
package and its Dart models in the Flutter module, and both are tested against shared fixtures. A
generated project's clients and backend must agree on contract versions. The proposed layout has a
`contracts/` directory.

## Decision
- A capability contract is defined **once**, in the capability (fixtures, plus a TypeScript runtime
  package and Dart models proven against them). It is never copied into a project.
- module/v2 replaces `contracts: string[]` with `contracts: [{ id, role: provides | consumes }]`.
- In a generated project, `contracts/contracts.json` (generated) records, for each contract, the
  provider app, the consumer apps and each one's pinned module. `doctor` fails when a provider and a
  consumer disagree on a contract's major.
- App-specific API additions belong to the team. They live as their own schemas in `contracts/` and
  are never upgraded by the toolkit.
- A breaking contract change is a new contract major (`booking/v2`) with new module majors (see
  ARCHITECTURE §9).

## Alternatives considered
- **A generated shared TypeScript contracts package per project.** Flutter can't consume it, and it
  duplicates the capability package.
- **OpenAPI generated from the backend.** It is useful for documentation later, but it makes the
  backend framework the source of truth, which breaks for Express vs NestJS parity.
