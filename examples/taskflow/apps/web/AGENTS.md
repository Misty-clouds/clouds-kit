# AGENTS.md — taskflow-web

Created from the CloudsKit `nextjs-web` starter 0.1.0. This file is yours: extend it with
this application's own rules.

1. **Read `.cloudskit/profile.json` first.** `web.transport` decides how toolkit modules call the
   API (`fetch`, or `custom` with your own client in `web.requestImport`).
2. **Toolkit-generated files are recorded in `.cloudskit/kit.lock.json`.** Files marked `generated`
   are replaced by upgrades — customize the `scaffold` files next to them instead.
3. **Server state lives in TanStack Query** (`app/providers.tsx`). Do not cache API data in component
   state or a global store.
4. **Public configuration** is read in `lib/config.ts`. Only `NEXT_PUBLIC_*` values reach the browser;
   never put a secret in one.
5. **No design system is included.** Screens use the app's own components; toolkit modules are headless.
6. **Definition of done:** `clouds-kit doctor --verify` passes (typecheck, test, build).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
