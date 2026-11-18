# Files the toolkit reads and writes in an application

| Path | Owner | Purpose |
| --- | --- | --- |
| `.cloudstech/profile.json` | application | Tenancy, persistence, paths, web transport, Flutter package/state management, design skill, instruction files, verification overrides. |
| `.cloudstech/kit.lock.json` | toolkit | Starter, installed module versions, artifact checksums, options, every written file with its ownership and hash, migrations, patches, pending conflicts, installed skills. Commit it. |
| `.cloudstech/vendor/*.tgz` | toolkit | Checksummed runtime packages referenced from `package.json` as `file:` dependencies. Commit them. |
| `.cloudstech/verification.json` | toolkit | Last `doctor --verify` result: commands, exit codes, durations, output tails. |
| `.cloudstech/journal.json` | toolkit | Exists only while an operation runs or after it was killed. `kit recover` restores from it. |
| `*.kit-new` | human | New upstream version of a file you edited. Merge, then delete it. |

`clouds-kit doctor` flags: edited generated files, missing files, checksum drift in vendored
packages, unresolved `*.kit-new`, interrupted operations, and framework versions that no longer
satisfy an installed module.
