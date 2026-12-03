# Requirements Document

## Introduction

CloudsKit is the product. TaskFlow (productivity) and Spendly (personal finance) are the proof:
two different applications created from the same foundation, with the same CLI and the same
capabilities, each with a little app-specific work on top.

This feature creates both apps reproducibly under `examples/` and adds the one screen that makes
each app feel like itself: a dashboard. Everything generic (accounts, API, database, CRUD,
Docker, Kiro steering) must come from CloudsKit. Only the dashboards and app names are written by
hand, in app-owned (`example` or `scaffold`) files, so `clouds-kit doctor` stays clean and an
upgrade never overwrites them.

Read first: `AGENTS.md`, `blueprints/fullstack/` (the blueprint both apps start from),
`capabilities/records/` (the CRUD capability and its hooks) and `.kiro/specs/records-flutter/`
(the mobile client this spec depends on for Requirement 4).

## Requirements

### Requirement 1: Reproducible generation

**User Story:** As a hackathon judge, I want to regenerate both apps from scratch with one
script, so that I can see the apps really come from CloudsKit.

#### Acceptance Criteria

1. WHEN `scripts/showcase.sh <dir>` runs THEN it SHALL create `taskflow` and `spendly` in `<dir>`
   using only `clouds-kit create fullstack … --yes` and `clouds-kit kit add records …` commands,
   printed as they run.
2. TaskFlow SHALL use `name=tasks fields="title:string,done:boolean,due:date?"`.
3. Spendly SHALL use `name=expenses fields="title:string,amount:number,category:string,spentOn:date"`.
4. WHEN the script finishes THEN `clouds-kit doctor --verify` SHALL pass in both projects.
5. The committed copies in `examples/` SHALL exclude `node_modules`, build output, `.data`, `.env`
   and any secret (T9).

### Requirement 2: TaskFlow dashboard (web)

**User Story:** As a TaskFlow user, I want to see how my work stands when I sign in, so that I
know what to do next.

#### Acceptance Criteria

1. WHEN a signed-in user opens `/` THEN the page SHALL show the counts of open tasks, done tasks
   and tasks due today or overdue, computed from the generated records hooks.
2. WHEN the user has no tasks THEN the page SHALL show an empty state with a link to `/tasks`.
3. The app name in the frame and the page title SHALL read "TaskFlow".

### Requirement 3: Spendly dashboard (web)

**User Story:** As a Spendly user, I want to see where my money went this month, so that I can
adjust my spending.

#### Acceptance Criteria

1. WHEN a signed-in user opens `/` THEN the page SHALL show this month's total and a per-category
   breakdown (a plain CSS bar list, with no chart library), computed from the generated records
   hooks.
2. WHEN amounts are shown THEN they SHALL be formatted with `Intl.NumberFormat` and the browser
   locale, with no hard-coded currency symbol.
3. The app name in the frame and the page title SHALL read "Spendly".

### Requirement 4: Mobile

**User Story:** As someone watching the demo, I want each app on a phone too, so that one
foundation clearly serves web and mobile.

#### Acceptance Criteria

1. WHEN `records-flutter` is released THEN the script SHALL also install it into each mobile app
   with `--set screen=example`, and the shell SHALL get a destination for the screen.
2. WHEN `records-flutter` is not released THEN the script SHALL skip this step and say so, and the
   mobile apps SHALL still sign in (auth only).

### Requirement 5: Runs both ways

**User Story:** As the presenter, I want both apps to run side by side, so that the final shot
shows them together.

#### Acceptance Criteria

1. WHEN both projects run with `clouds-kit dev` THEN their ports SHALL not clash (pass a different
   `--set` port, or document the `dev` flags that do it).
2. WHEN each project runs with `docker compose up --build` THEN sign-up, sign-in and CRUD SHALL work
   in a browser, with records stored in Postgres (`store=postgres`).
