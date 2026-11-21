# Files the toolkit reads and writes in an application

| Path | Owner | Purpose |
| --- | --- | --- |
| `.cloudstech/profile.json` | application | Tenancy, persistence, paths, web transport, Flutter package/state management, design skill, instruction files, verification overrides. |
| `.cloudstech/kit.lock.json` | toolkit | Starter, installed module versions, artifact checksums, options, every written file with its ownership and hash, migrations, patches, pending conflicts, installed skills. Commit it. |
| `.cloudstech/vendor/*.tgz` | toolkit | Checksummed runtime packages referenced from `package.json` as `file:` dependencies. Commit them. |
| `.cloudstech/verification.json` | toolkit | Last `doctor --verify` result: commands, exit codes, durations, output tails. |
| `.cloudstech/journal.json` | toolkit | Exists only while an operation runs or after it was killed. In a project it lives at the root for any change to a listed app. `kit recover` restores from it. |
| `<root>/.cloudstech/project.json` | application | Multi-app repositories only: each app's name, role, path, framework and dev port, plus capabilities, connections and presets. Written once by `project init` or a blueprint `create`, then edited by people. |
| `<root>/.cloudstech/project.lock.json` | toolkit | Points to every app's `kit.lock.json` and records the contract map (which app provides and consumes each contract, with the module each pins). Commit it. `project sync` rewrites it after hand edits. Also records the blueprint, project-level files and `pending` install steps. |
| `<root>/contracts/contracts.json` | toolkit | Blueprint projects: generated contract map (provider, consumers, pinned module per app). Kept current while unedited; `doctor --verify` checks every app pins the same contract major. |
| example files (listed in `project.lock.json` → `files`) | application | Blueprint starter screens. Never upgraded, never reported as drift, safe to delete. |
| `*.kit-new` | human | New upstream version of a file you edited. Merge, then delete it. |

`clouds-kit doctor` flags: edited generated files, missing files, checksum drift in vendored
packages, unresolved `*.kit-new`, interrupted operations, and framework versions that no longer
satisfy an installed module. At a project root it also checks every app against `project.json`
(missing apps, wrong framework, missing profiles) and reports a stale project lock.
