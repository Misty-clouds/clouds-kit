import { strict as assert } from "node:assert";
import { test } from "node:test";
import { Kysely, PostgresDialect, sql } from "kysely";
import pg from "pg";
import { DocumentsService, MemoryObjectStorage } from "./index.js";
import { KyselyDocumentRecords } from "./kysely.js";

/**
 * Runs against a real Postgres when DOCUMENTS_TEST_DATABASE_URL is set.
 * It creates and drops its own schema; point it at a disposable database.
 */
const url = process.env.DOCUMENTS_TEST_DATABASE_URL;

test("KyselyDocumentRecords against Postgres", { skip: !url && "DOCUMENTS_TEST_DATABASE_URL not set" }, async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = new Kysely<any>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url }) }) });
  const schema = `kit_test_${process.pid}`;
  try {
    await sql`create schema ${sql.id(schema)}`.execute(db);
    // Same DDL the generated migration emits.
    await db.schema
      .withSchema(schema)
      .createTable("document")
      .addColumn("id", "uuid", (c) => c.primaryKey())
      .addColumn("owner_key", "text", (c) => c.notNull())
      .addColumn("name", "text", (c) => c.notNull())
      .addColumn("mime_type", "text", (c) => c.notNull())
      .addColumn("size_bytes", "bigint", (c) => c.notNull().check(sql`size_bytes >= 0`))
      .addColumn("storage_key", "text", (c) => c.notNull().unique())
      .addColumn("subject_type", "text")
      .addColumn("subject_id", "text")
      .addColumn("uploaded_by", "text", (c) => c.notNull())
      .addColumn("version", "integer", (c) => c.notNull().defaultTo(1))
      .addColumn("created_at", "timestamptz", (c) => c.notNull().defaultTo(sql`now()`))
      .addColumn("uploaded_at", "timestamptz")
      .addColumn("deleted_at", "timestamptz")
      .execute();

    const storage = new MemoryObjectStorage();
    const service = new DocumentsService({
      records: new KyselyDocumentRecords(db, { table: `${schema}.document` as `${string}.${string}` }),
      storage,
    });
    const scope = { ownerKey: "acme", actorId: "u1" };
    const files = [
      { name: "100%_real.pdf", mimeType: "application/pdf", sizeBytes: 10 },
      { name: "sheet.csv", mimeType: "text/csv", sizeBytes: 20 },
      { name: "notes.txt", mimeType: "text/plain", sizeBytes: 30 },
    ];
    for (const file of files) {
      const ticket = await service.prepare(scope, file);
      storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: file.sizeBytes, contentType: file.mimeType });
      await service.complete(scope, ticket.id);
    }
    const pending = await service.prepare(scope, { name: "pending.pdf", mimeType: "application/pdf", sizeBytes: 1 });

    assert.equal((await service.list(scope)).total, 3, "pending row excluded");
    assert.equal((await service.list(scope, { search: "100%" })).total, 1, "LIKE wildcards are escaped");
    assert.equal((await service.list(scope, { search: "_" })).total, 1);
    assert.deepEqual((await service.list(scope, { kind: "spreadsheet" })).items.map((i) => i.name), ["sheet.csv"]);
    assert.deepEqual((await service.list(scope, { kind: "text" })).items.map((i) => i.name), ["notes.txt"]);
    assert.equal((await service.list({ ownerKey: "other", actorId: "x" })).total, 0);
    const sorted = await service.list(scope, { sortBy: "sizeBytes", sortOrder: "desc", limit: 1 });
    assert.deepEqual([sorted.items[0]?.sizeBytes, sorted.pages], [30, 3]);

    const first = (await service.list(scope, { search: "notes" })).items[0]!;
    await service.remove(scope, first.id);
    assert.equal((await service.list(scope)).total, 2);
    await assert.rejects(service.remove(scope, pending.id), /not found/i, "pending rows cannot be deleted");
  } finally {
    await sql`drop schema if exists ${sql.id(schema)} cascade`.execute(db);
    await db.destroy();
  }
});
