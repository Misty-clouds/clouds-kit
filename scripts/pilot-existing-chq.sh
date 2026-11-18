#!/usr/bin/env bash
# Existing-application proof: installs the documents capability into CHQ's
# real API (NestJS + Kysely), web (Next.js + @chq/sdk) and mobile (Flutter) apps
# inside a throwaway git worktree, runs each app's own checks, applies the
# migrations to a DISPOSABLE Postgres, exercises the HTTP lifecycle, then
# upgrades the API module 0.1.0 → 0.2.0.
#
#   scripts/pilot-existing-chq.sh <CHQ checkout> <work dir> <disposable CHQ_DATABASE_URL>
#
# The CHQ checkout is never modified: everything happens in <work dir>/chq.
# The database must be empty and disposable (pgvector image, as CHQ requires).
set -euo pipefail

CHQ="$(cd "${1:?CHQ checkout}" && pwd)"
WORK="${2:?work dir}"
export CHQ_DATABASE_URL="${3:?disposable CHQ_DATABASE_URL}"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
W="$WORK/chq"
LOG="$WORK/pilot-existing-chq.log"
: >"$LOG"
step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
run() { "$@" >>"$LOG" 2>&1 || { echo "FAILED: $*  (see $LOG)"; tail -30 "$LOG"; exit 1; }; }

step "worktree of $(git -C "$CHQ" rev-parse --short HEAD) + offline install"
git -C "$CHQ" worktree add --detach "$W" HEAD >>"$LOG" 2>&1
trap 'echo "worktree kept at $W (remove with: git -C $CHQ worktree remove --force $W)"' EXIT
(cd "$W" && run pnpm install --offline --frozen-lockfile && run pnpm --filter @chq/db build && run pnpm --filter @chq/types build)
touch "$W/apps/mobile/.env" # gitignored asset declared in pubspec.yaml
ok "baseline ready"

step "API (NestJS, Kysely, single-tenant): documents-nestjs 0.1.0"
cd "$W/apps/api"
run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudstech \
  --set persistence.engine=kysely --set persistence.migrationsDir=../../packages/db/src/migrations \
  --set persistence.schema=ops --set "persistence.afterMigration=pnpm db:migrate latest && pnpm db:generate" \
  --set 'verification.commands=["pnpm run typecheck","pnpm run test","pnpm run build"]'
out="$($KIT kit add documents-nestjs@0.1.0 --dry-run --set databaseImport=../database/database.service --set databaseService=DatabaseService 2>&1 || true)"
echo "$out" >>"$LOG"; grep -q "src/documents/documents.controller.ts already exists and was not written by the toolkit" <<<"$out"
ok "refuses to overwrite CHQ's own documents slice"
OPTS=(--set directory=kit-documents --set route=kit-documents --set table=kit_document --set tests=none
  --set databaseImport=../database/database.service --set databaseService=DatabaseService)
run $KIT kit add documents-nestjs@0.1.0 "${OPTS[@]}"
run $KIT doctor --verify
ok "CHQ typecheck + jest + nest build pass with the module"
(cd "$W" && run pnpm --filter @chq/db migrate latest)
ok "migrations applied (incl. toolkit table ops.kit_document)"

cat >"$W/apps/api/kit-documents-smoke.ts" <<'EOF'
// Boots the installed module with CHQ's real DatabaseModule (Kysely → Postgres) and the
// generated single-tenant scope; only object storage is in-memory (no R2 credentials here).
import "reflect-metadata";
import { strict as assert } from "node:assert";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MemoryObjectStorage } from "@cloudstech/documents-core";
import { DatabaseModule } from "./src/database/database.module";
import { DatabaseService } from "./src/database/database.service";
import { DocumentsModule } from "./src/kit-documents/documents.module";
import { DOCUMENTS_STORAGE } from "./src/kit-documents/documents.tokens";

const storage = new MemoryObjectStorage();
@Module({ imports: [DatabaseModule, DocumentsModule.withOverrides([{ provide: DOCUMENTS_STORAGE, useValue: storage }])] })
class Smoke {}

async function main() {
  const app = await NestFactory.create(Smoke, { logger: ["error"] });
  let user: { id: string } | undefined = { id: "0194f0b2-0000-7000-8000-000000000001" };
  app.use((req: { user?: unknown }, _res: unknown, next: () => void) => { req.user = user; next(); });
  await app.listen(0, "127.0.0.1");
  const base = (await app.getUrl()) + "/kit-documents";
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(base + path, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, body: text ? JSON.parse(text) : undefined };
  };
  try {
    const ticket = await call("POST", "/uploads", { name: "SOW 100%.pdf", mimeType: "application/pdf", sizeBytes: 2048, subjectType: "project", subjectId: "p-1" });
    assert.equal(ticket.status, 201, JSON.stringify(ticket.body));
    storage.put(`owners/cloudstech/documents/${ticket.body.id}`, { sizeBytes: 2048, contentType: "application/pdf" });
    assert.equal((await call("POST", `/${ticket.body.id}/complete`)).status, 200);
    assert.equal((await call("GET", "?search=100%25&subjectType=project&subjectId=p-1")).body.total, 1);
    assert.equal((await call("GET", `/${ticket.body.id}/download`)).status, 200);
    if (process.env.EXPECT_GET === "1") assert.equal((await call("GET", `/${ticket.body.id}`)).body.name, "SOW 100%.pdf");
    const row = (await app.get(DatabaseService).db.selectFrom("ops.kit_document" as never).selectAll().where("id" as never, "=", ticket.body.id as never).executeTakeFirstOrThrow()) as Record<string, unknown>;
    assert.equal(row.owner_key, "cloudstech");
    user = undefined;
    assert.equal((await call("GET", "")).status, 401);
    user = { id: "0194f0b2-0000-7000-8000-000000000001" };
    assert.equal((await call("DELETE", `/${ticket.body.id}`)).status, 204);
    console.log("PASS", row.id);
  } finally {
    await app.close();
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
EOF
run npx ts-node --transpile-only kit-documents-smoke.ts
ok "HTTP lifecycle against CHQ's DatabaseService + Postgres (401 without user, soft delete)"

step "API upgrade 0.1.0 → 0.2.0"
run $KIT kit upgrade documents-nestjs
run $KIT doctor --verify
(cd "$W" && run pnpm --filter @chq/db migrate latest)
EXPECT_GET=1 run npx ts-node --transpile-only kit-documents-smoke.ts
ok "upgraded; new subject-index migration applied; GET /kit-documents/:id works"
(cd "$W" && run pnpm --filter @chq/db migrate down && run pnpm --filter @chq/db migrate down && run pnpm --filter @chq/db migrate latest)
ok "both toolkit migrations roll back cleanly and re-apply"

step "Web (Next.js, @chq/sdk only): documents-next 0.1.0"
cd "$W/apps/web"
cat >lib/documents-request.ts <<'EOF'
import { request } from "@chq/sdk";
import type { DocumentsRequest } from "@cloudstech/documents-core/client";
import { api } from "./api";

/** CHQ-owned adapter: toolkit documents calls go through @chq/sdk (L6). */
export const documentsRequest: DocumentsRequest = ({ method, path, query, body }) =>
  request(
    path + (query ? `?${new URLSearchParams(query)}` : ""),
    { method, body: body === undefined ? undefined : JSON.stringify(body) },
    {
      baseUrl: process.env.NEXT_PUBLIC_API_URL,
      onRefresh: () =>
        api.auth
          .refresh()
          .then(() => true)
          .catch(() => false),
    }
  );
EOF
run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudstech --set web.transport=custom \
  --set web.requestImport=@/lib/documents-request \
  --set 'verification.commands=["pnpm run typecheck","pnpm exec eslint lib/documents lib/documents-request.ts","pnpm run build"]'
run $KIT kit add documents-next --set route=kit-documents --set queryRoot=kit-documents
run $KIT doctor --verify
ok "typecheck + CHQ ESLint (no raw fetch) + next build pass"

step "Mobile (Flutter, Riverpod): documents-flutter 0.1.0"
cd "$W/apps/mobile"
run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudstech \
  --set 'verification.commands=["flutter analyze --no-fatal-infos --no-fatal-warnings","flutter analyze lib/cloudstech test/cloudstech","flutter test test/cloudstech"]'
run $KIT kit add documents-flutter --set route=kit-documents
run $KIT doctor --verify
ok "whole-app analyze has no errors; generated Dart has zero issues; contract/repository tests pass"

step "Existing-application proof passed — log: $LOG"
