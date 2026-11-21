# AGENTS.md — {{app.name}}

Created from the Clouds Kit `{{starter.id}}` starter {{starter.version}}. This file is yours: extend it with
this application's own rules.

1. **Read `.cloudstech/profile.json` first.** `web.transport` decides how toolkit modules call the
   API (`fetch`, or `custom` with your own client in `web.requestImport`).
2. **Toolkit-generated files are recorded in `.cloudstech/kit.lock.json`.** Files marked `generated`
   are replaced by upgrades — customize the `scaffold` files next to them instead.
3. **Server state lives in TanStack Query** (`app/providers.tsx`). Do not cache API data in component
   state or a global store.
4. **Public configuration** is read in `lib/config.ts`. Only `NEXT_PUBLIC_*` values reach the browser;
   never put a secret in one.
5. **No design system is included.** Screens use the app's own components; toolkit modules are headless.
6. **Definition of done:** `clouds-kit doctor --verify` passes (typecheck, test, build).
