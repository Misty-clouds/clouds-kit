# Implementation Plan

- [x] 1. Write the generation script
  - [x] 1.1 Create `scripts/showcase.sh <dir>`: build the CLI, set the catalog as the pilots do,
    create `taskflow` and `spendly` from `fullstack`, and add `records` to api and web with the
    field specs from requirements.md
  - [x] 1.2 Give Spendly ports that don't clash with TaskFlow's (dev and Compose)
  - [x] 1.3 Install `records-flutter` into mobile when it is in the catalog; otherwise print a
    skip notice
  - [x] 1.4 Run `clouds-kit doctor --verify` in both projects at the end
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 4.1, 4.2, 5.1_

- [x] 2. Generate into `examples/`
  - Run the script into `examples/` and check `.gitignore` excludes node_modules, build output,
    `.data` and `.env`
  - Add `examples/README.md`
  - _Requirements: 1.5_

- [x] 3. TaskFlow dashboard
  - [x] 3.1 `apps/web/lib/dashboard.ts`: `taskSummary(tasks, today)` returning open, done and
    due-or-overdue counts, with a `node:test` test
  - [x] 3.2 `apps/web/app/page.tsx`: counts and empty state from the generated list hook
  - [x] 3.3 App name "TaskFlow" in the frame and title
  - _Requirements: 2.1, 2.2, 2.3_

- [x] 4. Spendly dashboard
  - [x] 4.1 `apps/web/lib/dashboard.ts`: `monthSummary(expenses, month)` returning the total and
    a per-category list sorted by amount, with a `node:test` test
  - [x] 4.2 `apps/web/app/page.tsx`: total and CSS bar list, using `Intl.NumberFormat`
  - [x] 4.3 App name "Spendly" in the frame and title
  - _Requirements: 3.1, 3.2, 3.3_

- [x] 5. Mobile destinations (not applicable: records-flutter is released, but both showcase apps are web-only, fullstack defaults to --mobile none; showcase.sh installs records-flutter whenever a project has a mobile app)
  - Add the records screen as a `ShellDestination` in both `apps/mobile/lib/main.dart` files
    (only if task 1.3 installed it)
  - _Requirements: 4.1_

- [x] 6. Prove both ways
  - [x] 6.1 `clouds-kit doctor --verify` in both projects
  - [x] 6.2 Both apps under `clouds-kit dev` at the same time: sign up and create one record each
  - [x] 6.3 `docker compose up --build` in each project: sign up and create, update and delete a
    record; confirm the rows are in Postgres; `docker compose down -v`
  - [x] 6.4 Record the results in `docs/VERIFICATION.md`
  - _Requirements: 1.4, 5.1, 5.2_
