# Architecture decision records

An ADR records a decision future contributors must preserve, or revisit on purpose. ADRs are
short and never rewritten. To change a decision, add a new ADR that supersedes the old one, and
update the old one's status line to point at it.

The pilot's decisions D1–D8 are in [ARCHITECTURE.md §13](../ARCHITECTURE.md#13-pilot-decisions-d1d8-still-in-force)
and remain in force. The ADRs below extend them for multi-application composition, presets and
orchestrator integration.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-asset-model.md) | Eight asset kinds. Blueprints compose released assets and hold no reusable functionality. | Accepted |
| [0002](0002-project-records.md) | A project manifest and project lock at the root, beside unchanged per-app profiles and locks. | Accepted (v1, M1) |
| [0003](0003-pinned-composition.md) | Blueprints pin exact versions, and the project lock records checksums. | Accepted (v1, M3) |
| [0004](0004-command-design.md) | `create <blueprint\|starter>`, role flags, prompts only on a TTY, capability resolution, `--target` selects an app. | Accepted (M1, M3; `app add` still proposed) |
| [0005](0005-ownership-extensions.md) | Add `example` ownership. Workflows and infra files are whole files, with no merge markers. | Accepted for `example` (M3); workflows and infra proposed |
| [0006](0006-multi-app-transactions.md) | Plan every app first, then apply under one project-root journal. Installs run after commit. | Accepted (built: M1 journal, M3 planning and installs) |
| [0007](0007-ci-presets.md) | CI presets generate files only. Activation and deployment approval stay human. | Proposed |
| [0008](0008-infrastructure-boundary.md) | The toolkit generates deployment config for a separate deployment tool's contract, and that tool executes it. | Accepted (supersedes AGENTS T6 wording) |
| [0009](0009-storage-domains.md) | App uploads, toolkit releases and orchestrator coding artifacts are separate storage domains. Orchestrator artifacts go to a durable volume, then a private bucket. | Accepted (orchestrator work pending) |
| [0010](0010-contracts.md) | Contracts ship with capabilities. Modules declare whether they provide or consume one. `contracts/` records the map. | Proposed |
| [0011](0011-authored-capabilities.md) | A capability with no proven source (booking) needs a reference consumer and cross-language proof before `pilot`. | Accepted |
| [0012](0012-project-aware-app-commands.md) | Apps listed in `project.json` change under the project-root journal with the project lock; discovery by framework; capability resolution never guesses. | Accepted (M1) |
| [0013](0013-blueprint-engine.md) | Blueprint `create` builds the whole project in staging, then copies it under one journal. Release checks pins. Examples are recorded in the project lock. Generated `contracts.json`, contract compatibility, `dev`, `project install`. | Accepted (M3) |

Statuses: **Proposed** means the design is agreed and not yet built. **Accepted** means it binds
current work. **Superseded** means read the ADR that replaced it.
