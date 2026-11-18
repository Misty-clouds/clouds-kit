import { sql, type Kysely } from "kysely";
import { documentKindRules } from "./files.js";
import type { DocumentRecord, DocumentRecords, DocumentScope, RecordPage } from "./ports.js";

/**
 * Kysely persistence for the table created by the documents migration.
 *
 * `table` must be schema-qualified (e.g. "app.document"); unqualified names
 * would silently depend on search_path. The database handle may be a
 * transaction, so callers can wrap a mutation and its audit row together.
 */
export interface KyselyDocumentRecordsOptions {
  table: `${string}.${string}`;
}

interface Row {
  id: string;
  owner_key: string;
  name: string;
  mime_type: string;
  size_bytes: string | number | bigint;
  storage_key: string;
  subject_type: string | null;
  subject_id: string | null;
  uploaded_by: string;
  version: number;
  created_at: Date | string;
  uploaded_at: Date | string | null;
  deleted_at: Date | string | null;
}

/** SQL mirror of `documentKind`: the same ordered rules as a CASE expression. */
function kindExpression() {
  const mime = sql`lower(mime_type)`;
  const branches = documentKindRules.map((rule) => {
    const tests = [
      ...(rule.exact?.length ? [sql`${mime} in (${sql.join(rule.exact.map((value) => sql.lit(value)))})`] : []),
      ...(rule.prefix ? [sql`${mime} like ${sql.lit(rule.prefix + "%")}`] : []),
    ];
    return sql`when ${sql.join(tests, sql` or `)} then ${sql.lit(rule.kind)}`;
  });
  return sql<string>`(case ${sql.join(branches, sql` `)} else 'other' end)`;
}

function date(value: Date | string | null): Date | null {
  return value === null ? null : value instanceof Date ? value : new Date(value);
}

function toRecord(row: Row): DocumentRecord {
  return {
    id: row.id,
    ownerKey: row.owner_key,
    name: row.name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    storageKey: row.storage_key,
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    uploadedBy: row.uploaded_by,
    version: row.version,
    createdAt: date(row.created_at)!,
    uploadedAt: date(row.uploaded_at),
    deletedAt: date(row.deleted_at),
  };
}

export class KyselyDocumentRecords implements DocumentRecords {
  constructor(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private readonly db: Kysely<any>,
    private readonly options: KyselyDocumentRecordsOptions
  ) {
    if (!/^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/.test(options.table)) {
      throw new Error(`Documents table must be schema-qualified identifiers: ${options.table}`);
    }
  }

  private get table() {
    return this.options.table;
  }

  async insertPending(record: DocumentRecord): Promise<void> {
    await this.db
      .insertInto(this.table)
      .values({
        id: record.id,
        owner_key: record.ownerKey,
        name: record.name,
        mime_type: record.mimeType,
        size_bytes: record.sizeBytes,
        storage_key: record.storageKey,
        subject_type: record.subjectType,
        subject_id: record.subjectId,
        uploaded_by: record.uploadedBy,
        version: record.version,
        created_at: record.createdAt,
      })
      .execute();
  }

  async get(scope: DocumentScope, id: string, options?: { includePending?: boolean }) {
    let query = this.db
      .selectFrom(this.table)
      .selectAll()
      .where("owner_key", "=", scope.ownerKey)
      .where("id", "=", id)
      .where("deleted_at", "is", null);
    if (!options?.includePending) query = query.where("uploaded_at", "is not", null);
    const row = (await query.executeTakeFirst()) as Row | undefined;
    return row ? toRecord(row) : undefined;
  }

  async markUploaded(scope: DocumentScope, id: string, at: Date) {
    const row = (await this.db
      .updateTable(this.table)
      .set({ uploaded_at: sql`coalesce(uploaded_at, ${at})` })
      .where("owner_key", "=", scope.ownerKey)
      .where("id", "=", id)
      .where("deleted_at", "is", null)
      .returningAll()
      .executeTakeFirst()) as Row | undefined;
    return row ? toRecord(row) : undefined;
  }

  async softDelete(scope: DocumentScope, id: string, at: Date) {
    const row = (await this.db
      .updateTable(this.table)
      .set({ deleted_at: at })
      .where("owner_key", "=", scope.ownerKey)
      .where("id", "=", id)
      .where("deleted_at", "is", null)
      .where("uploaded_at", "is not", null)
      .returningAll()
      .executeTakeFirst()) as Row | undefined;
    return row ? toRecord(row) : undefined;
  }

  async list(scope: DocumentScope, filter: Parameters<DocumentRecords["list"]>[1]): Promise<RecordPage> {
    let base = this.db
      .selectFrom(this.table)
      .where("owner_key", "=", scope.ownerKey)
      .where("uploaded_at", "is not", null)
      .where("deleted_at", "is", null);
    if (filter.search) {
      const pattern = "%" + filter.search.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
      base = base.where("name", "ilike", pattern);
    }
    if (filter.subjectType) base = base.where("subject_type", "=", filter.subjectType);
    if (filter.subjectId) base = base.where("subject_id", "=", filter.subjectId);
    if (filter.kind) base = base.where(kindExpression(), "=", filter.kind);
    const column = filter.sortBy === "name" ? "name" : filter.sortBy === "sizeBytes" ? "size_bytes" : "created_at";
    const [rows, count] = await Promise.all([
      base
        .selectAll()
        .orderBy(column, filter.sortOrder)
        .orderBy("id", filter.sortOrder)
        .limit(filter.limit)
        .offset((filter.page - 1) * filter.limit)
        .execute() as Promise<Row[]>,
      base.select((eb) => eb.fn.countAll<string>().as("total")).executeTakeFirstOrThrow() as Promise<{
        total: string | number;
      }>,
    ]);
    return { items: rows.map(toRecord), total: Number(count.total) };
  }
}
