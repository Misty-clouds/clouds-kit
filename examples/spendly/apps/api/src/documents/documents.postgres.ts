// Spendly, app-owned. Durable DocumentRecords for the documents capability, on the same
// Postgres (DATABASE_URL) as the expenses store. The table is created on first use.
import type { Pool } from "pg";
import {
  documentKind,
  type DocumentRecord,
  type DocumentRecords,
  type DocumentScope,
  type RecordPage,
} from "@cloudskit/documents-core";

const TABLE = "expense_documents";

const CREATE = `
CREATE TABLE IF NOT EXISTS ${TABLE} (
  id text PRIMARY KEY,
  owner_key text NOT NULL,
  name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  storage_key text NOT NULL,
  subject_type text,
  subject_id text,
  uploaded_by text NOT NULL,
  version integer NOT NULL,
  created_at timestamptz NOT NULL,
  uploaded_at timestamptz,
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS ${TABLE}_owner_subject ON ${TABLE} (owner_key, subject_type, subject_id);
`;

interface Row {
  id: string;
  owner_key: string;
  name: string;
  mime_type: string;
  size_bytes: string | number;
  storage_key: string;
  subject_type: string | null;
  subject_id: string | null;
  uploaded_by: string;
  version: number;
  created_at: Date;
  uploaded_at: Date | null;
  deleted_at: Date | null;
}

const toRecord = (row: Row): DocumentRecord => ({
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
  createdAt: row.created_at,
  uploadedAt: row.uploaded_at,
  deletedAt: row.deleted_at,
});

const SORT_COLUMNS = { createdAt: "created_at", name: "name", sizeBytes: "size_bytes" } as const;

export class PostgresDocumentRecords implements DocumentRecords {
  private ready: Promise<unknown> | undefined;

  constructor(private readonly pool: Pool) {}

  private init(): Promise<unknown> {
    this.ready ??= this.pool.query(CREATE).catch((error) => {
      this.ready = undefined;
      throw error;
    });
    return this.ready;
  }

  private async query(text: string, values: unknown[]): Promise<Row[]> {
    await this.init();
    return (await this.pool.query<Row>(text, values)).rows;
  }

  async insertPending(record: DocumentRecord): Promise<void> {
    await this.query(
      `INSERT INTO ${TABLE} (id, owner_key, name, mime_type, size_bytes, storage_key, subject_type, subject_id,
         uploaded_by, version, created_at, uploaded_at, deleted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        record.id, record.ownerKey, record.name, record.mimeType, record.sizeBytes, record.storageKey,
        record.subjectType, record.subjectId, record.uploadedBy, record.version, record.createdAt,
        record.uploadedAt, record.deletedAt,
      ]
    );
  }

  async get(scope: DocumentScope, id: string, options?: { includePending?: boolean }) {
    const rows = await this.query(
      `SELECT * FROM ${TABLE} WHERE id = $1 AND owner_key = $2 AND deleted_at IS NULL
       ${options?.includePending ? "" : "AND uploaded_at IS NOT NULL"}`,
      [id, scope.ownerKey]
    );
    return rows[0] ? toRecord(rows[0]) : undefined;
  }

  async markUploaded(scope: DocumentScope, id: string, at: Date) {
    const rows = await this.query(
      `UPDATE ${TABLE} SET uploaded_at = COALESCE(uploaded_at, $3)
       WHERE id = $1 AND owner_key = $2 AND deleted_at IS NULL RETURNING *`,
      [id, scope.ownerKey, at]
    );
    return rows[0] ? toRecord(rows[0]) : undefined;
  }

  async softDelete(scope: DocumentScope, id: string, at: Date) {
    const rows = await this.query(
      `UPDATE ${TABLE} SET deleted_at = $3
       WHERE id = $1 AND owner_key = $2 AND deleted_at IS NULL AND uploaded_at IS NOT NULL RETURNING *`,
      [id, scope.ownerKey, at]
    );
    return rows[0] ? toRecord(rows[0]) : undefined;
  }

  async list(scope: DocumentScope, filter: Parameters<DocumentRecords["list"]>[1]): Promise<RecordPage> {
    const where = ["owner_key = $1", "uploaded_at IS NOT NULL", "deleted_at IS NULL"];
    const values: unknown[] = [scope.ownerKey];
    const add = (clause: string, value: unknown) => {
      values.push(value);
      where.push(clause.replace("?", `$${values.length}`));
    };
    if (filter.search) add("name ILIKE ?", `%${filter.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    if (filter.subjectType) add("subject_type = ?", filter.subjectType);
    if (filter.subjectId) add("subject_id = ?", filter.subjectId);
    const rows = await this.query(`SELECT * FROM ${TABLE} WHERE ${where.join(" AND ")}`, values);
    // documentKind is derived from the MIME type in code, so that filter runs here.
    let records = rows.map(toRecord);
    if (filter.kind) records = records.filter((record) => documentKind(record.mimeType) === filter.kind);
    const column = SORT_COLUMNS[filter.sortBy];
    const direction = filter.sortOrder === "asc" ? 1 : -1;
    const key = (r: DocumentRecord) =>
      column === "name" ? r.name : column === "size_bytes" ? r.sizeBytes : r.createdAt.getTime();
    records.sort((a, b) => {
      const left = key(a);
      const right = key(b);
      return (left < right ? -1 : left > right ? 1 : a.id.localeCompare(b.id)) * direction;
    });
    const start = (filter.page - 1) * filter.limit;
    return { items: records.slice(start, start + filter.limit), total: records.length };
  }
}
