# records.http/v1 contract

Per-user CRUD for one named resource. Every records module (NestJS server, Next.js hooks, Flutter client) is written
against these routes, the shared field model in [`../shared/records.ts`](../shared/records.ts) and the
fixtures in `fixtures/`. A fixture change is a contract change: update every module in the same
release.

## The resource

A resource has a **name** and a **field spec**, both chosen when the module is installed and both
the same on the server and its clients:

- `name`: lowercase letters and digits, plural by convention (`tasks`, `expenses`). It is the route
  (`/tasks`), the folder the module generates and, with the Postgres store, the table name.
- `fields`: `name:type` pairs separated by commas, with `?` marking an optional field, for example
  `title:string,done:boolean,due:date?` (`fixtures/spec.json`). Field names are camelCase
  (`spentOn`); `id`, `ownerId`, `createdAt` and `updatedAt` are reserved.

| Type | JSON | Rules |
| --- | --- | --- |
| `string` | string | Trimmed; at most 10,000 characters; a required string may not be empty |
| `number` | number | Finite |
| `boolean` | `true` / `false` | |
| `date` | `"yyyy-mm-dd"` | A real calendar date, no time or zone |

Optional fields are always present in responses, as `null` when empty. Sending `null` (or `""`)
clears an optional field.

## Routes

Every route needs a signed-in user (`request.user`, set by auth-nestjs or the app's own auth).
Records are scoped to that user: another user's record answers `404`, exactly like a missing one.

| Method and path | Body | Success | Errors |
| --- | --- | --- | --- |
| `GET /<name>` | — | `200` `{ items }`, newest first (`record-list.json`) | `401` |
| `POST /<name>` | every required field (`create-input.json`) | `201` record (`record.json`) | `400` validation, `401` |
| `GET /<name>/:id` | — | `200` record | `401`, `404` |
| `PATCH /<name>/:id` | any subset of fields (`update-input.json`) | `200` record (`updated-record.json`) | `400`, `401`, `404` |
| `DELETE /<name>/:id` | — | `204` | `401`, `404` |

A record is its fields plus `id` (UUID), `createdAt` and `updatedAt` (ISO 8601 timestamps). The
owner is never returned.

**Errors** are JSON `{ statusCode, message, fieldErrors? }`. Validation refuses unknown fields and
reports every problem at once (`invalid-input.json` → `validation-error.json`).
