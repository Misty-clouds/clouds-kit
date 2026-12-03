# records capability (pilot)

Per-user CRUD for one named resource whose fields you choose on the command line. Contract:
[`records.http/v1`](contract/README.md).

**Works**

```bash
clouds-kit kit add records --target api --set name=tasks --set fields="title:string,done:boolean,due:date?"
clouds-kit kit add records --target web --set name=tasks --set fields="title:string,done:boolean,due:date?" --set page=example
clouds-kit kit add records --target mobile --set name=tasks --set fields="title:string,done:boolean,due:date?" --set screen=example
```

- **records-nestjs** (NestJS): `GET/POST /<name>`, `GET/PATCH/DELETE /<name>/:id`, every query scoped
  to `request.user` (set by auth-nestjs); 401 when signed out, 404 for another user's record.
  Stores: `store=file` (default, a git-ignored `.data/<name>.json`), `store=postgres` (plain `pg`,
  connection from `DATABASE_URL`, which has no default) or `store=memory`.
- **records-next** (Next.js): `lib/<name>/` with the field spec, a typed client, a cookie transport
  (`scaffold`) and TanStack Query hooks (`useRecords`, `useRecord`, `useCreateRecord`,
  `useUpdateRecord`, `useDeleteRecord`). `--set page=example` adds an app-owned page at
  `app/<name>/page.tsx`: a table and a create/edit form generated from the fields, styled by the
  auth-app stylesheet. Link it from the sidebar by adding `{ href: "/<name>", label: "…" }` to
  `lib/navigation.ts`.
- **records-flutter** (Flutter): `lib/cloudskit/records/` with the field spec parsed in Dart (a port
  of the shared model: same grammar, validation and messages), models (`RecordItem`, with
  `DateTime` for date fields), a `RecordsTransport` interface (no `dart:io`, no `http`), a
  `RecordsRepository` that sends the bearer token from a token provider, and a `RecordsController`
  (`ChangeNotifier`) with optimistic create, update and delete that roll back on failure, plus
  generated contract and controller tests. `--set screen=example` adds an app-owned screen at
  `lib/<name>/<name>_screen.dart`: a list, a bottom-sheet form generated from the fields, tap to
  edit and swipe to delete, styled only by the app's theme. Add it to `AppShell` as a
  `ShellDestination` in `lib/main.dart`; in an auth-app project, implement `RecordsTransport` by
  wrapping `HttpAuthTransport` and mapping `AuthApiException` to `RecordsException`.

**Field spec.** `name:type` pairs separated by commas; types `string`, `number`, `boolean`, `date`
(`yyyy-mm-dd`); a `?` suffix makes a field optional. The template engine has no loops, so the spec
is rendered as a string into `records.fields.ts` / `lib/<name>/fields.ts` and the generic code in
[`shared/records.ts`](shared/records.ts) (inlined into both TypeScript modules at release) parses,
validates and renders from it. The Flutter module renders it into `records_fields.dart` and parses it
with a Dart port that its generated contract test checks against the same fixtures. Server and client must use the same spec.

**Postgres.** The table is generated from the fields: `id uuid`, `owner_id`, one typed column per
field (`spentOn` → `spent_on date`, `NOT NULL` unless optional), `created_at`, `updated_at`, and an
`(owner_id, created_at)` index. The migration is idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD
COLUMN IF NOT EXISTS` for fields added later, under an advisory lock) and runs on boot. After a
build, `node dist/<name>/records.postgres.js --print` prints the SQL and
`node --env-file=.env dist/<name>/records.postgres.js` applies it. Without `DATABASE_URL`,
production refuses to start; development boots and the routes answer 503. The generated
`test/<name>.postgres.test.ts` runs against `RECORDS_TEST_DATABASE_URL` when it is set.

**Limits (pilot).** One resource per app: the install lock is keyed by module id, so a second
`kit add records` re-configures the same resource rather than adding another. Changing `fields`
later regenerates the generated files; the project-owned page and providers stay as they are.
No pagination, sorting or filtering parameters yet.

Proof: [`scripts/pilot-records.sh`](../../scripts/pilot-records.sh); results in
[docs/VERIFICATION.md](../../docs/VERIFICATION.md).
