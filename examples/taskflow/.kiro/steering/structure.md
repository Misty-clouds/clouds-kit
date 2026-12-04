---
inclusion: always
---

# Structure

```
taskflow/
├── apps/api/                 NestJS API
│   ├── src/main.ts, src/setup.ts      bootstrap, CORS
│   ├── src/config.ts                  typed environment config
│   ├── src/app.module.ts              root module; `kit add` registers new modules here
│   ├── src/auth/                      accounts and sessions (auth.providers.ts is yours, the rest is generated)
│   ├── test/                          node:test HTTP tests
│   └── Dockerfile
├── apps/web/                 Next.js web app
│   ├── app/                           routes: page.tsx (home), sign-in/, layout.tsx
│   ├── components/app-frame.tsx       signed-in frame: redirects to /sign-in without a session
│   ├── lib/auth/                      auth client and hooks (transport.ts is yours, the rest is generated)
│   ├── lib/navigation.ts              sidebar entries
│   └── Dockerfile
├── contracts/contracts.json           generated: which app provides and consumes each API contract
├── .cloudskit/                        project.json (yours), project.lock.json (toolkit records)
├── .kiro/                             steering and hooks for Kiro
├── docker-compose.yml                 postgres, api, web└── .env.example                       compose settings; copy to .env (never committed)
```

## Conventions

- Each app has `.cloudskit/profile.json` (its conventions: paths, port, tenancy, API base variable)
  and `.cloudskit/kit.lock.json` (every file the toolkit wrote, with its ownership).
- Read an app's `AGENTS.md` before changing it.
- New API features: a NestJS module folder under `apps/api/src/<feature>/`, imported in
  `app.module.ts`, guarded with `@UseGuards(RequireAuth)` when it needs a signed-in user.
- New web pages: `apps/web/app/<route>/page.tsx` as client components using TanStack Query;
  add a sidebar entry in `lib/navigation.ts`. Call the API through a transport like
  `lib/auth/transport.ts` (cookies, `credentials: "include"`).
- API contracts shared between apps are declared by modules; `contracts/contracts.json` is regenerated
  by the toolkit, never edited by hand.
