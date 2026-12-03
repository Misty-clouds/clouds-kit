---
inclusion: always
---

# Structure

```
{{project.name}}/
├── {{apps.api.path}}/                 NestJS API
│   ├── src/main.ts, src/setup.ts      bootstrap, CORS
│   ├── src/config.ts                  typed environment config
│   ├── src/app.module.ts              root module; `kit add` registers new modules here
│   ├── src/auth/                      accounts and sessions (auth.providers.ts is yours, the rest is generated)
│   ├── test/                          node:test HTTP tests
│   └── Dockerfile
{{#if apps.web.present=true}}
├── {{apps.web.path}}/                 Next.js web app
│   ├── app/                           routes: page.tsx (home), sign-in/, layout.tsx
│   ├── components/app-frame.tsx       signed-in frame: redirects to /sign-in without a session
│   ├── lib/auth/                      auth client and hooks (transport.ts is yours, the rest is generated)
│   ├── lib/navigation.ts              sidebar entries
│   └── Dockerfile
{{/if}}
{{#if apps.mobile.present=true}}
├── {{apps.mobile.path}}/              Flutter app (lib/auth/ screens, lib/cloudskit/ generated code)
{{/if}}
├── contracts/contracts.json           generated: which app provides and consumes each API contract
├── .cloudskit/                        project.json (yours), project.lock.json (toolkit records)
├── .kiro/                             steering and hooks for Kiro
├── docker-compose.yml                 postgres, api{{#if apps.web.present=true}}, web{{/if}}
└── .env.example                       compose settings; copy to .env (never committed)
```

## Conventions

- Each app has `.cloudskit/profile.json` (its conventions: paths, port, tenancy, API base variable)
  and `.cloudskit/kit.lock.json` (every file the toolkit wrote, with its ownership).
- Read an app's `AGENTS.md` before changing it.
- New API features: a NestJS module folder under `{{apps.api.path}}/src/<feature>/`, imported in
  `app.module.ts`, guarded with `@UseGuards(RequireAuth)` when it needs a signed-in user.
{{#if apps.web.present=true}}
- New web pages: `{{apps.web.path}}/app/<route>/page.tsx` as client components using TanStack Query;
  add a sidebar entry in `lib/navigation.ts`. Call the API through a transport like
  `lib/auth/transport.ts` (cookies, `credentials: "include"`).
{{/if}}
- API contracts shared between apps are declared by modules; `contracts/contracts.json` is regenerated
  by the toolkit, never edited by hand.
