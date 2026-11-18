import type {
  DocumentRecord,
  DocumentRecords,
  DocumentScope,
  ObjectStorage,
  RecordPage,
  StoredObject,
} from "./ports.js";
import { documentKind } from "./files.js";

/**
 * In-process adapters for tests, demos and local development.
 * They are not durable and must not back a production deployment.
 */
export class MemoryDocumentRecords implements DocumentRecords {
  readonly rows = new Map<string, DocumentRecord>();

  async insertPending(record: DocumentRecord): Promise<void> {
    if (this.rows.has(record.id)) throw new Error("Duplicate document id");
    this.rows.set(record.id, { ...record });
  }

  async get(scope: DocumentScope, id: string, options?: { includePending?: boolean }) {
    const row = this.rows.get(id);
    if (!row || row.ownerKey !== scope.ownerKey || row.deletedAt) return undefined;
    if (!row.uploadedAt && !options?.includePending) return undefined;
    return { ...row };
  }

  async markUploaded(scope: DocumentScope, id: string, at: Date) {
    const row = this.rows.get(id);
    if (!row || row.ownerKey !== scope.ownerKey || row.deletedAt) return undefined;
    row.uploadedAt ??= at;
    return { ...row };
  }

  async softDelete(scope: DocumentScope, id: string, at: Date) {
    const row = this.rows.get(id);
    if (!row || row.ownerKey !== scope.ownerKey || row.deletedAt || !row.uploadedAt) return undefined;
    row.deletedAt = at;
    return { ...row };
  }

  async list(scope: DocumentScope, filter: Parameters<DocumentRecords["list"]>[1]): Promise<RecordPage> {
    const search = filter.search?.toLowerCase();
    const rows = [...this.rows.values()].filter(
      (row) =>
        row.ownerKey === scope.ownerKey &&
        row.uploadedAt &&
        !row.deletedAt &&
        (!search || row.name.toLowerCase().includes(search)) &&
        (!filter.kind || documentKind(row.mimeType) === filter.kind) &&
        (!filter.subjectType || row.subjectType === filter.subjectType) &&
        (!filter.subjectId || row.subjectId === filter.subjectId)
    );
    const direction = filter.sortOrder === "asc" ? 1 : -1;
    rows.sort((a, b) => {
      const left = filter.sortBy === "name" ? a.name : filter.sortBy === "sizeBytes" ? a.sizeBytes : a.createdAt.getTime();
      const right = filter.sortBy === "name" ? b.name : filter.sortBy === "sizeBytes" ? b.sizeBytes : b.createdAt.getTime();
      return (left < right ? -1 : left > right ? 1 : a.id.localeCompare(b.id)) * direction;
    });
    const start = (filter.page - 1) * filter.limit;
    return { items: rows.slice(start, start + filter.limit).map((row) => ({ ...row })), total: rows.length };
  }
}

/** Storage double: "uploads" are simulated with `put`. Signed URLs are inert. */
export class MemoryObjectStorage implements ObjectStorage {
  readonly objects = new Map<string, StoredObject>();

  constructor(private readonly baseUrl = "https://storage.invalid") {}

  put(key: string, object: StoredObject): void {
    this.objects.set(key, object);
  }

  async presignPut(input: { key: string; contentType: string }) {
    return {
      url: `${this.baseUrl}/${encodeURI(input.key)}?signature=memory`,
      headers: { "Content-Type": input.contentType, "If-None-Match": "*" },
    };
  }

  async head(key: string) {
    return this.objects.get(key);
  }

  async presignGet(input: { key: string }) {
    return `${this.baseUrl}/${encodeURI(input.key)}?download=memory`;
  }
}
