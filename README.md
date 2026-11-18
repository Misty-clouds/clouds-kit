# Cloudstech toolkit (`cloudstech-kit`)

Reusable functionality for Cloudstech applications — capability modules, framework starters,
installation records and portable agent skills — that every app can adopt **without** taking on
another app's database, API, control plane, design or business rules.

Status: **pilot (0.x)**. One capability (`documents`) across NestJS, Next.js and Flutter, one
starter (`nestjs-api`). Local repository only; no registry publication yet.

## Quick start

```bash
pnpm install && pnpm build          # builds @cloudstech/clouds-kit → packages/kit/dist/clouds-kit.cjs
alias clouds-kit="node $PWD/packages/kit/dist/clouds-kit.cjs"

clouds-kit kit list                 # capabilities, implementations, starters, skills
clouds-kit create nestjs-api ../my-api --pm npm
cd ../my-api
clouds-kit kit info documents-nestjs          # compatibility, options, files, env, provenance
clouds-kit kit add documents-nestjs --dry-run # full plan, writes nothing
clouds-kit kit add documents-nestjs
clouds-kit skills install                     # framework-matched agent skills → .agents/skills
clouds-kit doctor --verify                    # integrity + typecheck/test/build → .cloudstech/verification.json
```

In an **existing** app: `clouds-kit profile init --set tenancy.mode=single|organization …`
first, review the profile, then `kit add`. With CHQ's CLI installed, every command is also
`clouds <command>` (CHQ forwards `create|kit|skills|profile|doctor` to `clouds-kit`).

## Commands

| Command | Does |
| --- | --- |
| `create <starter> <dir>` | Writes a versioned starter, its profile and lock; installs dependencies. |
| `kit list` / `kit info <id>` | Discovery; `info` also answers "is *this* project compatible?" |
| `kit add <module>[@range]` | Plans and applies an installation (`--dry-run`, `--set option=value`, `--no-install`). |
| `kit upgrade <module> [--to range]` | Three-way upgrade along a declared upgrade path. |
| `kit recover` | Restores every file touched by an interrupted operation. |
| `skills list` / `skills install [names]` | Portable agent skills (incl. `agents/` metadata), recorded in the lock. |
| `profile init` / `profile show` | The project profile modules are generated from. Tenancy is never guessed. |
| `doctor [--verify]` | Integrity checks; `--verify` runs the recorded verification profiles. |
| `release [--check]` | Maintainers: build immutable artifacts + catalog (`--check` for CI). |

Catalog source: `--catalog <dir | git+url#ref>` or `CLOUDS_KIT_CATALOG`; defaults to this checkout.

## Repository layout

```
packages/kit/                      clouds-kit CLI + engine (manifest, plan, journal, lock, release, verify)
capabilities/<id>/capability.json  capability metadata and contract id
capabilities/<id>/contract/        shared behavior fixtures (TypeScript and Dart tests use them)
capabilities/<id>/packages/        stable runtime npm packages (vendored into apps as checksummed tarballs)
capabilities/<id>/modules/<m>/     framework integration: module.json + files/ templates
starters/<id>/                     starter.json + files/
skills/<name>/                     portable agent skills (SKILL.md, references/, agents/)
releases/                          immutable released artifacts + SHA256SUMS
catalog/catalog.json               generated index of every released version
scripts/pilot*.sh                  reproducible pilot proofs
docs/                              architecture, manifest format, verification record
```

Read [`AGENTS.md`](AGENTS.md) before changing anything, and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the decisions behind it.
