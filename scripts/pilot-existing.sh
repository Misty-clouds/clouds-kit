#!/usr/bin/env bash
# Existing-application proof: installs the documents capability into a real, existing
# pnpm monorepo — its API (NestJS + Kysely), web (Next.js + the app's own API client) and
# mobile (Flutter) apps — inside a throwaway git worktree, runs each app's own checks,
# applies the migrations to a DISPOSABLE Postgres, exercises the HTTP lifecycle, then
# upgrades the API module 0.1.0 → 0.2.0.
#
#   DB_PACKAGE=@acme/db scripts/pilot-existing.sh <app checkout> <work dir> <disposable database URL>
#
# The checkout is never modified: everything happens in <work dir>/app.
# The database must be empty and disposable (use the Postgres image the app requires).
#
# Expected layout of the existing app (override with the variables below):
#   API_DIR=apps/api        NestJS app with src/database/database.{module,service}.ts (Kysely)
#   WEB_DIR=apps/web        Next.js app
#   MOBILE_DIR=apps/mobile  Flutter app
#   MIGRATIONS_DIR=../../packages/db/src/migrations   (relative to API_DIR)
# Other inputs:
#   DB_PACKAGE         pnpm package that owns the migrations (`migrate latest|down`); required
#   DB_URL_VAR         env var the app reads the database URL from (default DATABASE_URL)
#   DB_SCHEMA          Postgres schema for the toolkit table (default ops)
#   AFTER_MIGRATION    command the profile records to run after a migration is added
#                      (default: pnpm db:migrate latest && pnpm db:generate)
#   PREBUILD_PACKAGES  packages to build after install (default: $DB_PACKAGE)
#   WEB_ADAPTER        app-owned TypeScript file exporting `documentsRequest: DocumentsRequest`
#                      through the app's own API client; copied to $WEB_DIR/lib/documents-request.ts.
#                      Without it the web step is skipped.
set -euo pipefail

APP="$(cd "${1:?existing app checkout}" && pwd)"
WORK="${2:?work dir}"
DB_URL_VAR="${DB_URL_VAR:-DATABASE_URL}"
export "$DB_URL_VAR"="${3:?disposable database URL}"
DB_PACKAGE="${DB_PACKAGE:?set DB_PACKAGE to the pnpm package that owns the migrations}"
DB_SCHEMA="${DB_SCHEMA:-ops}"
PREBUILD_PACKAGES="${PREBUILD_PACKAGES:-$DB_PACKAGE}"
API_DIR="${API_DIR:-apps/api}"
WEB_DIR="${WEB_DIR:-apps/web}"
MOBILE_DIR="${MOBILE_DIR:-apps/mobile}"
MIGRATIONS_DIR="${MIGRATIONS_DIR:-../../packages/db/src/migrations}"
AFTER_MIGRATION="${AFTER_MIGRATION:-pnpm db:migrate latest && pnpm db:generate}"
WEB_ADAPTER="${WEB_ADAPTER:-}"
[ -z "$WEB_ADAPTER" ] || WEB_ADAPTER="$(cd "$(dirname "$WEB_ADAPTER")" && pwd)/$(basename "$WEB_ADAPTER")"
KIT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
KIT="node $KIT_ROOT/packages/kit/dist/clouds-kit.cjs"
mkdir -p "$WORK"
WORK="$(cd "$WORK" && pwd)"
W="$WORK/app"
LOG="$WORK/pilot-existing.log"
: >"$LOG"
step() { printf '\n== %s\n' "$*" | tee -a "$LOG"; }
ok() { printf '   ✓ %s\n' "$*" | tee -a "$LOG"; }
run() { "$@" >>"$LOG" 2>&1 || { echo "FAILED: $*  (see $LOG)"; tail -30 "$LOG"; exit 1; }; }
migrate() { (cd "$W" && run pnpm --filter "$DB_PACKAGE" migrate "$@"); }

step "worktree of $(git -C "$APP" rev-parse --short HEAD) + offline install"
git -C "$APP" worktree add --detach "$W" HEAD >>"$LOG" 2>&1
trap 'echo "worktree kept at $W (remove with: git -C $APP worktree remove --force $W)"' EXIT
(cd "$W" && run pnpm install --offline --frozen-lockfile)
for pkg in $PREBUILD_PACKAGES; do (cd "$W" && run pnpm --filter "$pkg" build); done
[ ! -d "$W/$MOBILE_DIR" ] || touch "$W/$MOBILE_DIR/.env" # some apps declare a gitignored .env asset in pubspec.yaml
ok "baseline ready"

step "API (NestJS, Kysely, single-tenant): documents-nestjs 0.1.0"
cd "$W/$API_DIR"
run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudskit \
  --set persistence.engine=kysely --set "persistence.migrationsDir=$MIGRATIONS_DIR" \
  --set "persistence.schema=$DB_SCHEMA" --set "persistence.afterMigration=$AFTER_MIGRATION" \
  --set 'verification.commands=["pnpm run typecheck","pnpm run test","pnpm run build"]'
if [ -e src/documents/documents.controller.ts ]; then
  out="$($KIT kit add documents-nestjs@0.1.0 --dry-run --set databaseImport=../database/database.service --set databaseService=DatabaseService 2>&1 || true)"
  echo "$out" >>"$LOG"; grep -q "src/documents/documents.controller.ts already exists and was not written by the toolkit" <<<"$out"
  ok "refuses to overwrite the app's own documents slice"
fi
OPTS=(--set directory=kit-documents --set route=kit-documents --set table=kit_document --set tests=none
  --set databaseImport=../database/database.service --set databaseService=DatabaseService)
run $KIT kit add documents-nestjs@0.1.0 "${OPTS[@]}"
run $KIT doctor --verify
ok "app typecheck + jest + nest build pass with the module"
migrate latest
ok "migrations applied (incl. toolkit table $DB_SCHEMA.kit_document)"

sed "s/__SCHEMA__/$DB_SCHEMA/" >"$W/$API_DIR/kit-documents-smoke.ts" <<'EOF'
// Boots the installed module with the app's real DatabaseModule (Kysely → Postgres) and the
// generated single-tenant scope; only object storage is in-memory (no R2 credentials here).
import "reflect-metadata";
import { strict as assert } from "node:assert";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { MemoryObjectStorage } from "@cloudskit/documents-core";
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
    storage.put(`owners/cloudskit/documents/${ticket.body.id}`, { sizeBytes: 2048, contentType: "application/pdf" });
    assert.equal((await call("POST", `/${ticket.body.id}/complete`)).status, 200);
    assert.equal((await call("GET", "?search=100%25&subjectType=project&subjectId=p-1")).body.total, 1);
    assert.equal((await call("GET", `/${ticket.body.id}/download`)).status, 200);
    if (process.env.EXPECT_GET === "1") assert.equal((await call("GET", `/${ticket.body.id}`)).body.name, "SOW 100%.pdf");
    const row = (await app.get(DatabaseService).db.selectFrom("__SCHEMA__.kit_document" as never).selectAll().where("id" as never, "=", ticket.body.id as never).executeTakeFirstOrThrow()) as Record<string, unknown>;
    assert.equal(row.owner_key, "cloudskit");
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
ok "HTTP lifecycle against the app's DatabaseService + Postgres (401 without user, soft delete)"

step "API upgrade 0.1.0 → 0.2.0"
run $KIT kit upgrade documents-nestjs
run $KIT doctor --verify
migrate latest
EXPECT_GET=1 run npx ts-node --transpile-only kit-documents-smoke.ts
ok "upgraded; new subject-index migration applied; GET /kit-documents/:id works"
migrate down && migrate down && migrate latest
ok "both toolkit migrations roll back cleanly and re-apply"

if [ -n "$WEB_ADAPTER" ]; then
  step "Web (Next.js, the app's own API client): documents-next 0.1.0"
  cd "$W/$WEB_DIR"
  mkdir -p lib && cp "$WEB_ADAPTER" lib/documents-request.ts
  run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudskit --set web.transport=custom \
    --set web.requestImport=@/lib/documents-request \
    --set 'verification.commands=["pnpm run typecheck","pnpm exec eslint lib/documents lib/documents-request.ts","pnpm run build"]'
  run $KIT kit add documents-next --set route=kit-documents --set queryRoot=kit-documents
  run $KIT doctor --verify
  ok "typecheck + the app's ESLint + next build pass"
else
  step "Web: skipped (set WEB_ADAPTER to the app-owned documents request adapter)"
fi

step "Mobile (Flutter, Riverpod): documents-flutter 0.1.0"
cd "$W/$MOBILE_DIR"
run $KIT profile init --set tenancy.mode=single --set tenancy.ownerKey=cloudskit \
  --set 'verification.commands=["flutter analyze --no-fatal-infos --no-fatal-warnings","flutter analyze lib/cloudskit test/cloudskit","flutter test test/cloudskit"]'
run $KIT kit add documents-flutter --set route=kit-documents
run $KIT doctor --verify
ok "whole-app analyze has no errors; generated Dart has zero issues; contract/repository tests pass"

step "Existing-application proof passed — log: $LOG"
