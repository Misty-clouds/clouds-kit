---
name: documents-integration
description: Integrate the Cloudstech documents capability (private two-phase uploads, scoped listing, signed downloads, soft delete) into a NestJS API, Next.js app or Flutter app, and customize its authorization scope, persistence, storage, audit and UI. Use when an app needs file uploads or a documents screen.
version: 0.1.0
frameworks: [nestjs, nextjs, flutter]
model_task: coding
kind: coding
---

# Documents capability

Load `cloudstech-kit` first. Contract: `documents.http/v1` (`@cloudstech/documents-core` contracts;
Dart models are proven against the same fixtures).

## The model

1. `POST /documents/uploads` validates name/type/size, writes a **pending** record under a
   scope-prefixed storage key and returns a short-lived signed `PUT` (`If-None-Match: *`).
2. The client uploads bytes **directly to storage** — never through the API.
3. `POST /documents/:id/complete` checks the object exists with the declared size and type; only the
   uploader can complete. Pending rows are invisible everywhere else.
4. `GET /documents` lists, `GET /documents/:id/download` returns a 5-minute signed link,
   `DELETE /documents/:id` soft-deletes (bytes are retained).

## What the application must decide (and where)

| Decision | Where | Rule |
| --- | --- | --- |
| Authorization scope | NestJS `documents.scope.ts` | The **only** place a `DocumentScope` is built. `ownerKey` = constant for single-owner apps, organization id for organization-scoped apps. Never derive it from request input. |
| Persistence | NestJS `documents.providers.ts` | `KyselyDocumentRecords` over the migrated table (schema-qualified), or the app's own `DocumentRecords`. Memory records are for tests only. |
| Storage | env with the module's prefix | Bucket-scoped credentials; the bucket stays private. Missing config → 503, never a fallback. |
| Audit | `documents.providers.ts` → `DOCUMENTS_AUDIT` | Apps whose rules require an audit row per mutation **must** supply a `DocumentAudit`. |
| Limits | `documents.providers.ts` policy | `maxBytes`, `allowedMimeTypes`, `subjectTypes` (what documents may attach to). |
| Web transport | Next.js `transport.ts` | Apps with a mandated API client (an SDK) set `web.transport=custom` and export `documentsRequest` from it; never add a raw `fetch` where the app forbids one. |
| Mobile transport | Flutter `DocumentsTransport` implementation | Over the app's HTTP client and auth; `putObject` sends no app credentials. |
| UI | the app | Use `profile.design.skill`. The capability ships hooks/providers, not screens. |

## Verify

`clouds-kit doctor --verify` in every app you changed. The NestJS module's generated
`test/documents.e2e.test.ts` proves the HTTP lifecycle and scope isolation; the Flutter module's
contract test proves the models against the shared fixtures. Then exercise one real upload against
the configured bucket before calling the feature done.

Framework notes: [references/frameworks.md](references/frameworks.md).
