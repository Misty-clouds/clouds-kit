# Framework notes — documents

## NestJS (`documents-nestjs`)
- CommonJS Nest apps (the default). Generated relative imports carry no extension.
- `DocumentsModule.withOverrides([...])` replaces any provider by token (`DOCUMENTS_RECORDS`,
  `DOCUMENTS_STORAGE`, `DOCUMENTS_AUDIT`, `DOCUMENTS_POLICY`, `DOCUMENTS_SCOPE`).
- Kysely persistence requires `--set databaseImport=… --set databaseService=…` so the records
  provider can inject the app's own database owner.
- The global auth guard must run before the controller; the scope resolver answers 401 without
  `request.user`.

## Next.js (`documents-next`)
- `hooks.ts` is a client module (`"use client"`); `server.ts` is safe in server components.
- `prefetchDocuments(queryClient, transport, filter)` uses the same query key as `useDocuments`,
  so hydration needs no client refetch.
- `useRemoveDocument` is optimistic with rollback; uploads invalidate lists when settled.

## Flutter (`documents-flutter`)
- No HTTP package is added. Implement `DocumentsTransport` over the app's client.
- With Riverpod: override `documentsTransportProvider`; `documentsListProvider(filter)` is an
  auto-disposing family keyed by `DocumentFilter` value equality.
