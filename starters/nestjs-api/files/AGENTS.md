# AGENTS.md — {{app.name}}

Created from the Clouds Kit `{{starter.id}}` starter {{starter.version}}. This file is yours: extend it with
this application's own rules.

1. **Read `.cloudstech/profile.json` first.** It records tenancy, persistence, paths and design
   decisions. Toolkit modules are generated from it; change it deliberately, not in passing.
2. **Toolkit-generated files are recorded in `.cloudstech/kit.lock.json`.** Files marked `generated`
   are replaced by upgrades — customize the `scaffold` files next to them instead. Editing a
   generated file is allowed but makes the next upgrade report a conflict (`*.kit-new`).
3. **Add capabilities through the toolkit:** `clouds-kit kit list`, `clouds-kit kit info <module>`,
   `clouds-kit kit add <capability> --dry-run`, then without `--dry-run`.
4. **Configuration lives in `src/config.ts`** and comes from the environment (`.env.example` lists it).
   Add new settings there, validated at startup, rather than reading `process.env` across the code.
5. **Definition of done:** `clouds-kit doctor --verify` passes (typecheck, test, build).
6. **No authentication is included.** Add an auth guard that sets `request.user` before exposing
   any module that builds a scope from it; modules answer 401 without one.
