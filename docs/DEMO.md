# Demo: one foundation, two products

A script for recording the CloudsKit demo (under 3 minutes): TaskFlow and Spendly built from the
same foundation. Every command here has been run end to end (see
[VERIFICATION.md](VERIFICATION.md)). Record in real time, then speed up installs and Docker builds
in editing.

## Before recording

1. **Free the ports.** TaskFlow uses 3000 (API), 3001 (web) and 5432 (Postgres); Spendly uses 4000, 4001 and 55433. Stop anything
   else on them: `lsof -nP -iTCP:3000 -iTCP:3001 -iTCP:5432 -sTCP:LISTEN`.
2. **Build the CLI** from the clone: `pnpm install && pnpm build && (cd packages/kit && npm link)`.
   Then `clouds-kit kit list` should list the `records` capability, and
   `clouds-kit create fullstack x --yes --dry-run` should print a plan (it writes nothing).
3. **Warm the caches** so builds are short on camera: run the whole TaskFlow flow below once in a
   scratch directory, then `docker compose down -v` and delete it. npm and Docker layer caches
   make the real take much faster.
4. **Use Chrome**, at `http://localhost:…` (not 127.0.0.1). Under Compose the session cookie is
   `Secure`, which Chrome allows on localhost but Safari may not.
5. Have two secrets ready for each app's `.env`: `openssl rand -base64 32` (AUTH_SECRET) and
   `openssl rand -hex 24` (POSTGRES_PASSWORD).
6. Open an empty folder in the terminal, e.g. `mkdir ~/demo && cd ~/demo`.

## Shot list

### 0:00–0:15 The problem

Over the README or an empty terminal:

> Every new software project starts with the same repetitive engineering work: authentication,
> database configuration, API architecture, frontend setup and infrastructure. I built CloudsKit
> to eliminate that repetition. Today I'll show one foundation powering two completely different
> applications, starting from an empty directory.

### 0:15–0:45 Create the foundation

```bash
clouds-kit create fullstack taskflow
```

Answer the prompts (Enter keeps the defaults: web `nextjs`, mobile `none`, or type `flutter`
to show the mobile app). While it installs (speed up), say what was generated: an API with
accounts, a signed-in web app, Docker Compose with Postgres and Kiro steering. Then:

```bash
cd taskflow
ls -a; ls .kiro/steering .kiro/hooks
```

### 0:45–1:30 Build TaskFlow

```bash
clouds-kit kit add records --target api --set name=tasks --set fields="title:string,done:boolean,due:date?" --set store=postgres
clouds-kit kit add records --target web --set name=tasks --set fields="title:string,done:boolean,due:date?" --set page=example
```

Point out what `kit add` prints: the options, every file it creates, and which ones are
`project-owned` (yours to edit) versus generated (CloudsKit upgrades them). Then run it with Docker:

```bash
cp .env.example .env        # paste the two secrets
docker compose up --build -d
```

In Chrome at http://localhost:3001: **Create an account** → you land signed in → open
http://localhost:3001/tasks → **New task** → toggle **Done** → **Edit** → **Delete**. Then show
that the table was generated from the field list:

```bash
docker compose exec postgres psql -U app -d taskflow -c '\d tasks' -c 'select title, done, due from tasks'
```

### 1:30–2:00 Kiro

Open `taskflow` in Kiro.

- Show `.kiro/steering/product.md`, `tech.md` and `structure.md`: CloudsKit wrote them for this
  project, so the agent already knows the stack and the rules (generated vs scaffold files).
- Ask Kiro: *"Add Tasks to the sidebar navigation."* It edits `apps/web/lib/navigation.ts`, and
  the **web typecheck hook** from `.kiro/hooks/` runs on its own.
- Cut to the CloudsKit repository in Kiro: `.kiro/specs/` (requirements → design → tasks for
  `records-flutter` and `showcase-apps`), `.kiro/steering/` and `.kiro/hooks/`, which enforce
  CloudsKit's own release rules while it is developed.

### 2:00–2:35 Build Spendly on the same foundation

```bash
cd ~/demo
clouds-kit create fullstack spendly --yes
cd spendly
clouds-kit kit add records --target api --set name=expenses --set fields="title:string,amount:number,category:string,spentOn:date" --set store=postgres
clouds-kit kit add records --target web --set name=expenses --set fields="title:string,amount:number,category:string,spentOn:date" --set page=example
cp .env.example .env        # secrets, plus API_PORT=4000, WEB_PORT=4001, POSTGRES_PORT=55433
docker compose up --build -d
```

In Chrome at http://localhost:4001: create an account → `/expenses` → add two or three expenses.

### 2:35–2:55 Final showcase

Put TaskFlow (3001) and Spendly (4001) side by side, in two Chrome profiles (or one normal and
one private window). Both fresh projects use a `session` cookie on `localhost`, and cookies do not
separate by port, so in one profile signing in to one app signs you out of the other. Alternatively,
change `cookieName` in Spendly's `apps/api/src/auth/auth.providers.ts` (an app-owned file) to
`spendly_session` before `docker compose up --build`, as `examples/spendly` does. Then in a terminal:

```bash
clouds-kit doctor --verify
```

> Two different products, one foundation. CloudsKit generated the accounts, the API, the
> database schema, the web app, Docker and the Kiro context, and it keeps them upgradeable. The
> products are TaskFlow and Spendly. CloudsKit is what built them.

## After recording

```bash
(cd ~/demo/taskflow && docker compose down -v)
(cd ~/demo/spendly && docker compose down -v)
```
