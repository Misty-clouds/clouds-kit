# Tenancy patterns

| | single | organization |
| --- | --- | --- |
| Scope | `{ ownerKey: "<constant>", actorId }` | `{ ownerKey: organizationId, actorId }` |
| Built in | one resolver reading the authenticated user | one request-scoped resolver fed by the auth guard |
| Rows | no tenant column | tenant column `NOT NULL`, composite FKs on (tenant, id) |
| Storage keys | `owners/<constant>/…` | `owners/<organizationId>/…` (or the app's prefix) |
| Cross-scope reads | n/a | a separately named, audited method — never a flag |

Examples in Cloudstech's own estate: CHQ is single-tenant (one owner, no tenant columns);
LYMB is organization-scoped (`OrgScope` first parameter, `organization_id NOT NULL`).
