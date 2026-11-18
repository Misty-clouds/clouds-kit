---
name: nestjs-capability
description: Add or extend a capability in any NestJS API while honouring that application's own profile — tenancy, persistence, write boundaries, audit and API contract. Use for NestJS work in a client or internal application that is not covered by an app-specific skill.
version: 0.1.0
frameworks: [nestjs]
model_task: coding
kind: coding
---

# NestJS capability (profile-driven)

This skill carries no application's rules. It tells you **where to find them** and how to apply
the toolkit's patterns within them.

## Workflow

1. Read the app's instruction files and `.cloudstech/profile.json`. Note: tenancy mode, persistence
   engine and migration directory, audit requirements, response contract, and any write-ownership
   rules (which process may write which schema).
2. Prefer an existing toolkit module (`clouds-kit kit list`). Write new code only for what the app
   uniquely needs.
3. Tenancy:
   - `single`: one owner. Do not add `organization_id`/`tenant_id` columns or parameters.
   - `organization`: every business row carries the organization key; every repository method
     takes the scope as its first parameter; the scope is built in one place from auth.
   See [references/tenancy.md](references/tenancy.md).
4. Persistence follows the app: if it uses Kysely, migrations live where the profile says, have
   `up` and `down`, inline their literals and use schema-qualified tables. Never introduce a second
   schema authority or an ORM the app does not already use.
5. Controllers map domain rows to views; repositories stay pure. Follow the app's response shape
   (bare payloads unless the app says otherwise) and its error mapping.
6. Every consequential mutation writes the app's audit record if it has one.
7. Verify with the app's own definition of done plus `clouds-kit doctor --verify`.
