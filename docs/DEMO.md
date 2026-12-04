# Demo: start with a shell, add features, ship

A script for recording the CloudsKit demo (under 3 minutes). The story matches the README:

1. start from a shell that only knows how to sign people in;
2. add a feature with one command, across the API and the web app;
3. let an agent (Kiro) take the generated code further: the theme and the navigation;
4. show finished templates (TaskFlow and Spendly) built from the same blocks.

Every command here has been run end to end (see [VERIFICATION.md](VERIFICATION.md)). Record in real
time, then speed up installs in editing.

## Ports

| What | API | Web | Postgres | How it runs |
| --- | --- | --- | --- | --- |
| `studio`, built live on camera | 3000 | 3001 | none (file store) | `clouds-kit dev` |
| TaskFlow template | 8000 | 8001 | 55432 | Docker Compose, started before recording (plus MinIO on 9000 for attachments) |
| Spendly template | 4000 | 4001 | 55433 | Docker Compose, started before recording (plus MinIO on 9002 for receipts) |

Avoid 6000 and 7000 for the web apps: Chrome blocks 6000, and macOS uses 7000 for AirPlay.

## Before recording

1. **Free the ports:**
   `lsof -nP -iTCP:3000 -iTCP:3001 -iTCP:8000 -iTCP:8001 -iTCP:4000 -iTCP:4001 -iTCP:55432 -iTCP:55433 -iTCP:9000 -iTCP:9002 -sTCP:LISTEN`
   should print nothing.
2. **Build the CLI** from the clone: `pnpm install && pnpm build && (cd packages/kit && npm link)`.
   `clouds-kit kit list` should list `auth`, `records` and `documents`.
3. **Warm the caches.** Run the whole "studio" flow below once in a scratch directory, then delete
   it. The npm cache makes the real take much faster.
4. **Start the two templates** from the clone. For each one, copy `.env.example` to `.env`, fill in
   `AUTH_SECRET` (`openssl rand -base64 32`) and `POSTGRES_PASSWORD` (`openssl rand -hex 24`), and
   set the ports:

   ```bash
   cd examples/taskflow && cp .env.example .env
   # edit .env: secrets (also MINIO_ROOT_PASSWORD), then API_PORT=8000  WEB_PORT=8001  POSTGRES_PORT=55432
   docker compose up --build -d

   cd ../spendly && cp .env.example .env
   # edit .env: secrets (also MINIO_ROOT_PASSWORD), then API_PORT=4000  WEB_PORT=4001  POSTGRES_PORT=55433
   docker compose up --build -d
   ```

   In Chrome, create an account in each (http://localhost:8001 and http://localhost:4001) and add
   three or four tasks and expenses across two or three categories, so the dashboards have
   something to show. Each template uses its own session cookie (`taskflow_session`,
   `spendly_session`), so both stay signed in, next to `studio`, in one Chrome profile.
5. **Use Chrome** at `http://localhost:…`, not 127.0.0.1. Under Compose the session cookie is
   `Secure`, which Chrome allows on localhost but Safari may not.
6. **Rehearse the Kiro prompt** (1:15) once on the warm-up project. Kiro's output varies between
   runs. The change it should make is three variables in `apps/web/app/globals.css` (`--accent` in
   the light and dark blocks, `--radius`) and one line in `apps/web/lib/navigation.ts`. If Kiro
   wanders, make those edits by hand on camera; the visual result is the same.
7. Open an empty folder in the terminal: `mkdir ~/demo && cd ~/demo`. Have Kiro installed.

## Shot list

### 0:00–0:15 The idea

Over the README or an empty terminal:

> Every product starts with the same work: accounts, an API, a database, a web app, Docker. Then
> the features. CloudsKit turns all of that into building blocks. You start with a shell, add
> features one command at a time, and let your AI agent take it from there. Let me build one from
> an empty folder.

### 0:15–0:40 Start with a shell

```bash
clouds-kit create fullstack studio
```

It asks two yes/no questions: **Add a web app (nextjs)? [Y/n]** (press Enter) and **Add a mobile
app (flutter)? [y/N]** (press Enter for none, or `y` for a Flutter app as well). While it installs
(speed up), say what it made: an API with accounts, a signed-in web app, Postgres and Docker
Compose, and Kiro steering and hooks. Then:

```bash
cd studio
ls -a .kiro/steering .kiro/hooks
clouds-kit dev
```

In Chrome at http://localhost:3001: **Create an account**. You land in the signed-in shell, with
only **Home** in the sidebar.

> That's the shell: accounts and a signed-in app. No features yet.

### 0:40–1:15 Add a feature

Stop `clouds-kit dev` (Ctrl-C), then:

```bash
clouds-kit kit add records --target api --set name=projects --set fields="name:string,budget:number,launch:date?"
clouds-kit kit add records --target web --set name=projects --set fields="name:string,budget:number,launch:date?" --set page=example
clouds-kit dev
```

Point out what `kit add` prints: the options, every file it creates, and which ones are
`project-owned` (yours) and which are generated (CloudsKit upgrades them). In Chrome, open
http://localhost:3001/projects, click **New project** and add one. The form came from the field list.

Then show the next block without installing it:

```bash
clouds-kit kit add documents --target api --dry-run
```

> One more command and the same app takes private file uploads. Every feature is a block like
> this, built for the API, the web app and the mobile app.

### 1:15–1:50 The agent takes it further

Open `studio` in Kiro.

- Open `.kiro/steering/tech.md` and scroll to **Generated or yours**: the agent knows which files it
  may rewrite and which CloudsKit maintains.
- Ask Kiro:

  > Rebrand this app as Studio: a deep green accent, rounder cards, and a Projects link in the
  > sidebar.

  It edits `app/globals.css` and `lib/navigation.ts`, both app-owned, and the **web typecheck
  hook** from `.kiro/hooks/` runs on its own.
- Reload http://localhost:3001/projects: green buttons and avatar, rounder table, and **Projects**
  in the sidebar. Every generated page follows the same tokens.
- In the terminal: `clouds-kit doctor`. No drift, because the agent changed only files you own.

> CloudsKit writes the foundation in a way the agent understands, so it builds on it instead of
> rewriting it.

### Spendly, created live

`spendly` is a released blueprint: the fullstack shell composed with `records` (expenses) and
`documents` (receipts), plus app-owned Spendly screens. In an empty folder:

```bash
clouds-kit create spendly myspend --yes
cd myspend && clouds-kit dev            # api :3000, web :3001 (stop anything else on those ports)
```

Open http://localhost:3001, create an account, add an expense, see the dashboard. Receipts need a
bucket (`DOCUMENTS_S3_*` in `apps/api/.env`); without one the panel says storage isn't configured.

### 1:50–2:25 Templates: finished products

Switch to the two templates already running:

- **TaskFlow** at http://localhost:8001: the dashboard (open, done, overdue, attachments), then
  `/tasks`: toggle a task to **Done**, open **Attachments** on a task and upload a file (`records` and
  `documents` working together).
- **Spendly** at http://localhost:4001: this month's total, the per-category breakdown and the
  receipt count, then `/expenses`: open **Receipts** on an expense.

> Same blocks, finished: a fullstack shell plus a `records` feature each (and `documents` for
> attachments and receipts), stored in Postgres, with a small hand-written dashboard on top. More templates are coming.

To show that the Postgres table came from the field list:

```bash
(cd ~/path/to/clouds-kit/examples/spendly && docker compose exec postgres psql -U app -d spendly -c '\d expenses')
```

### 2:25–2:45 Built with Kiro

Cut to the CloudsKit repository in Kiro:

- `.kiro/specs/`: `records-flutter` and `showcase-apps`, each with requirements, a design and a task
  list, every task ticked.
- `.kiro/hooks/`: they enforce CloudsKit's own release rules while it is developed (a changed block
  must get a version bump and a fresh release).

### 2:45–2:55 Close

> Start with a shell, add features, let your agent make it yours. That's CloudsKit.

## After recording

```bash
(cd ~/path/to/clouds-kit/examples/taskflow && docker compose down -v)
(cd ~/path/to/clouds-kit/examples/spendly && docker compose down -v)
rm -rf ~/demo
```

`examples/*/.env` is git-ignored, so the template folders stay clean.
