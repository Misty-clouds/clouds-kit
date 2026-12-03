# ADR-0004 — Command design for composition

Status: Accepted · 2026-11-19 · `--target`, `--dir` and capability resolution implemented in M1 ([ADR-0012](0012-project-aware-app-commands.md)); blueprint `create`, prompts and `dev` in M3 ([ADR-0013](0013-blueprint-engine.md)); `app add`, a TTY prompt for `--module`, `--ci` and `--infra` remain proposed

## Context
The intended experience includes `clouds-kit create booking bookly [--backend …] [--web …] [--mobile …]`
and `clouds-kit kit add haptics --target apps/mobile`. The current CLI has `create <starter> <dir>`,
`kit add <module>`, `--cwd`, and `skills install --target <skills dir>`. Other tools (for example an
agent orchestrator or a wrapper CLI) may forward these commands to `clouds-kit`.

## Decision
1. **One `create` verb.** The first argument is a blueprint id or a starter id, and the catalog keeps
   those ids unique across both kinds. The second argument is the project name, which is also the
   default directory (`--dir` overrides it).
2. **Role flags.** `--backend|--web|--mobile <framework|none>` select the blueprint's app for that
   role. In `v1alpha1`, a blueprint has at most one app per role (schema-enforced). `--with` and
   `--without <capability>` toggle optional capabilities. `--ci` and `--infra <preset>` select presets.
   Presets are never implied.
3. **Prompts only on an interactive terminal.** On a TTY, missing choices are prompted in order
   (backend, web, mobile, optional capabilities, presets), with blueprint defaults preselected.
   Without a TTY, a missing choice is an error that lists the flags, unless `--yes` accepts the
   defaults. Orchestrators and coding agents always pass explicit flags.
4. **Capability resolution.** `kit add <x>` matches a module id first (today's behavior), then a
   capability id. A capability resolves to the module for the target app's detected framework. The
   most specific framework wins, so Next.js is preferred over React. No match is a blocker. Several
   matches prompt on a TTY, or require `--module`.
5. **`--target` selects an app**, by its `project.json` name or by path. `skills install --target`
   (a skills directory today) is renamed to `--dir`. During 0.x the old meaning stays for one minor
   version with a warning.
6. **Starting development is separate.** `clouds-kit dev` runs each app's own dev command with the
   environment wired. `create --dev` calls it only after a successful create.

## Consequences
- `create nestjs-api my-api` keeps working unchanged.
- Agents get a deterministic, flag-only interface. Interactive use stays convenient.
- Existing forwarders need no change. A wrapper that forwards an explicit command list must add new
  subcommands (`project`, `app`, `ci`, `infra`, `dev`) to it.

## Alternatives considered
- `clouds-kit new bookly --blueprint booking`. That is clearer for blueprints, but it adds a second
  creation verb and moves away from the examples the team already uses.
- `--app <name>` instead of `--target`. That avoids the rename, but `target` is already what agent
  orchestrators commonly call the app a delegation works on. The skills option is the odd one out.
- Silent defaults without a TTY. Rejected: automation would create apps nobody chose.
