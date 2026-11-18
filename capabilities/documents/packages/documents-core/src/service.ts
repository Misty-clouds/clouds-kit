import type { ZodType } from "zod";
import {
  documentFilter,
  prepareUploadInput,
  type DocumentFilter,
  type DocumentList,
  type DocumentView,
  type DownloadLink,
  type UploadTicket,
} from "./contracts.js";
import {
  DocumentNotFoundError,
  DocumentValidationError,
  StorageUnavailableError,
} from "./errors.js";
import { documentKind } from "./files.js";
import {
  defaultDocumentPolicy,
  type DocumentAudit,
  type DocumentPolicy,
  type DocumentRecord,
  type DocumentRecords,
  type DocumentScope,
  type ObjectStorage,
} from "./ports.js";

export interface DocumentsServiceOptions {
  records: DocumentRecords;
  /** Undefined means storage is not configured; storage operations fail with 503. */
  storage: ObjectStorage | undefined;
  audit?: DocumentAudit;
  policy?: Partial<DocumentPolicy>;
  now?: () => Date;
  newId?: () => string;
}

/** Parse untrusted input against a contract, converting failures to a domain error. */
export function parseContract<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  throw new DocumentValidationError("Invalid documents request", fieldErrors);
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Unknown or malformed ids are "not found" — they never reach persistence. */
function requireId(id: string): string {
  if (typeof id !== "string" || !uuidPattern.test(id)) throw new DocumentNotFoundError();
  return id;
}

export function toDocumentView(record: DocumentRecord): DocumentView {
  return {
    id: record.id,
    name: record.name,
    mimeType: record.mimeType,
    kind: documentKind(record.mimeType),
    sizeBytes: record.sizeBytes,
    subjectType: record.subjectType,
    subjectId: record.subjectId,
    version: record.version,
    createdAt: record.createdAt.toISOString(),
    uploadedAt: record.uploadedAt ? record.uploadedAt.toISOString() : null,
  };
}

/**
 * Two-phase private upload, scoped listing, signed download and soft delete.
 *
 * 1. `prepare` validates the declared file, writes a *pending* record under a
 *    scope-prefixed storage key, and returns a short-lived signed PUT.
 * 2. The client uploads bytes directly to storage.
 * 3. `complete` confirms the object exists with the declared size and type,
 *    then marks the record uploaded. Only the uploader can complete.
 *
 * Bytes never transit the API. Pending records are invisible to reads.
 */
export class DocumentsService {
  private readonly policy: DocumentPolicy;
  private readonly now: () => Date;
  private readonly newId: () => string;

  constructor(private readonly options: DocumentsServiceOptions) {
    this.policy = { ...defaultDocumentPolicy, ...options.policy };
    this.now = options.now ?? (() => new Date());
    this.newId = options.newId ?? (() => globalThis.crypto.randomUUID());
  }

  async list(scope: DocumentScope, rawFilter: unknown = {}): Promise<DocumentList> {
    const filter: DocumentFilter = parseContract(documentFilter, rawFilter ?? {});
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 24;
    const result = await this.options.records.list(scope, {
      ...filter,
      page,
      limit,
      sortBy: filter.sortBy ?? "createdAt",
      sortOrder: filter.sortOrder ?? "desc",
    });
    return {
      items: result.items.map(toDocumentView),
      total: result.total,
      page,
      pages: Math.max(1, Math.ceil(result.total / limit)),
    };
  }

  /** One uploaded document in scope. Added in 0.2.0. */
  async get(scope: DocumentScope, id: string): Promise<DocumentView> {
    requireId(id);
    const record = await this.options.records.get(scope, id);
    if (!record?.uploadedAt) throw new DocumentNotFoundError();
    return toDocumentView(record);
  }

  async prepare(scope: DocumentScope, rawInput: unknown): Promise<UploadTicket> {
    const input = parseContract(prepareUploadInput, rawInput);
    if (input.sizeBytes > this.policy.maxBytes) {
      throw new DocumentValidationError("File is too large", {
        sizeBytes: [`Maximum size is ${this.policy.maxBytes} bytes`],
      });
    }
    if (this.policy.allowedMimeTypes && !this.policy.allowedMimeTypes.includes(input.mimeType)) {
      throw new DocumentValidationError("File type is not allowed", {
        mimeType: ["This file type is not accepted"],
      });
    }
    if (input.subjectType && this.policy.subjectTypes && !this.policy.subjectTypes.includes(input.subjectType)) {
      throw new DocumentValidationError("Unknown subject type", {
        subjectType: ["This subject type cannot hold documents"],
      });
    }
    const storage = this.requireStorage();
    const id = this.newId();
    const storageKey = this.keyFor(scope, id);
    const createdAt = this.now();
    const signed = await storage
      .presignPut({
        key: storageKey,
        contentType: input.mimeType,
        sizeBytes: input.sizeBytes,
        expiresInSeconds: this.policy.uploadTtlSeconds,
      })
      .catch(() => {
        throw new StorageUnavailableError();
      });
    await this.options.records.insertPending({
      id,
      ownerKey: scope.ownerKey,
      name: input.name,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      storageKey,
      subjectType: input.subjectType ?? null,
      subjectId: input.subjectId ?? null,
      uploadedBy: scope.actorId,
      version: 1,
      createdAt,
      uploadedAt: null,
      deletedAt: null,
    });
    await this.options.audit?.record(scope, {
      action: "document.upload_requested",
      documentId: id,
      detail: { name: input.name, mimeType: input.mimeType, sizeBytes: input.sizeBytes },
    });
    return {
      id,
      method: "PUT",
      url: signed.url,
      headers: signed.headers,
      expiresAt: new Date(createdAt.getTime() + this.policy.uploadTtlSeconds * 1000).toISOString(),
    };
  }

  async complete(scope: DocumentScope, id: string): Promise<DocumentView> {
    requireId(id);
    const record = await this.options.records.get(scope, id, { includePending: true });
    if (!record || record.uploadedBy !== scope.actorId) throw new DocumentNotFoundError("Upload not found");
    if (record.uploadedAt) return toDocumentView(record);
    if (this.now().getTime() - record.createdAt.getTime() > this.policy.pendingTtlSeconds * 1000) {
      throw new DocumentValidationError("Upload expired; please upload again");
    }
    this.assertKeyInScope(scope, record);
    const object = await this.requireStorage()
      .head(record.storageKey)
      .catch(() => {
        throw new StorageUnavailableError("Could not verify the uploaded file");
      });
    if (!object) throw new DocumentValidationError("File has not finished uploading");
    if (object.sizeBytes !== record.sizeBytes || (object.contentType && object.contentType !== record.mimeType)) {
      throw new DocumentValidationError("Uploaded file does not match its declared size or type");
    }
    const completed = await this.options.records.markUploaded(scope, id, this.now());
    if (!completed) throw new DocumentNotFoundError("Upload not found");
    await this.options.audit?.record(scope, {
      action: "document.create",
      documentId: id,
      detail: { name: completed.name },
    });
    return toDocumentView(completed);
  }

  async download(scope: DocumentScope, id: string): Promise<DownloadLink> {
    requireId(id);
    const record = await this.options.records.get(scope, id);
    if (!record?.uploadedAt) throw new DocumentNotFoundError();
    this.assertKeyInScope(scope, record);
    const url = await this.requireStorage()
      .presignGet({
        key: record.storageKey,
        fileName: record.name,
        expiresInSeconds: this.policy.downloadTtlSeconds,
      })
      .catch(() => {
        throw new StorageUnavailableError();
      });
    return {
      url,
      expiresAt: new Date(this.now().getTime() + this.policy.downloadTtlSeconds * 1000).toISOString(),
    };
  }

  /** Soft delete. The private object is retained; signed links expire on their own. */
  async remove(scope: DocumentScope, id: string): Promise<void> {
    requireId(id);
    const removed = await this.options.records.softDelete(scope, id, this.now());
    if (!removed) throw new DocumentNotFoundError();
    await this.options.audit?.record(scope, {
      action: "document.delete",
      documentId: id,
      detail: { name: removed.name },
    });
  }

  keyFor(scope: DocumentScope, id: string): string {
    const prefix = this.policy.keyPrefix(scope);
    if (!prefix.endsWith("/")) throw new Error("Document key prefixes must end with '/'");
    return prefix + id;
  }

  private assertKeyInScope(scope: DocumentScope, record: DocumentRecord): void {
    if (record.ownerKey !== scope.ownerKey || !record.storageKey.startsWith(this.policy.keyPrefix(scope))) {
      throw new DocumentNotFoundError();
    }
  }

  private requireStorage(): ObjectStorage {
    if (!this.options.storage) throw new StorageUnavailableError("Document storage is not configured");
    return this.options.storage;
  }
}
