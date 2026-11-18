import type { DocumentFilter } from "./contracts.js";

/**
 * Who is acting and whose documents they may touch.
 *
 * The application builds this in exactly one place from its own auth context.
 * `ownerKey` is the authorization boundary: a constant for a single-owner app,
 * the organization id for an organization-scoped app. Every record read and
 * every storage key is bounded by it. The toolkit never derives it.
 */
export interface DocumentScope {
  readonly ownerKey: string;
  readonly actorId: string;
}

/** The persisted document. Domain shape only — views are mapped by the service. */
export interface DocumentRecord {
  id: string;
  ownerKey: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  subjectType: string | null;
  subjectId: string | null;
  uploadedBy: string;
  version: number;
  createdAt: Date;
  uploadedAt: Date | null;
  deletedAt: Date | null;
}

export interface RecordPage {
  items: DocumentRecord[];
  total: number;
}

/**
 * Persistence port. Every method is scoped; implementations must filter on
 * `scope.ownerKey` and must never return soft-deleted rows.
 */
export interface DocumentRecords {
  insertPending(record: DocumentRecord): Promise<void>;
  get(
    scope: DocumentScope,
    id: string,
    options?: { includePending?: boolean }
  ): Promise<DocumentRecord | undefined>;
  markUploaded(scope: DocumentScope, id: string, at: Date): Promise<DocumentRecord | undefined>;
  softDelete(scope: DocumentScope, id: string, at: Date): Promise<DocumentRecord | undefined>;
  list(
    scope: DocumentScope,
    filter: Required<Pick<DocumentFilter, "page" | "limit" | "sortBy" | "sortOrder">> &
      Omit<DocumentFilter, "page" | "limit" | "sortBy" | "sortOrder">
  ): Promise<RecordPage>;
}

export interface StoredObject {
  sizeBytes: number;
  contentType: string | undefined;
}

/** Private object storage. Implementations never make an object public. */
export interface ObjectStorage {
  presignPut(input: {
    key: string;
    contentType: string;
    sizeBytes: number;
    expiresInSeconds: number;
  }): Promise<{ url: string; headers: Record<string, string> }>;
  head(key: string): Promise<StoredObject | undefined>;
  presignGet(input: { key: string; fileName: string; expiresInSeconds: number }): Promise<string>;
}

export interface DocumentAuditEvent {
  action:
    | "document.upload_requested"
    | "document.create"
    | "document.delete";
  documentId: string;
  detail?: Record<string, unknown>;
}

/** Optional audit sink. Apps with an audit log must supply one. */
export interface DocumentAudit {
  record(scope: DocumentScope, event: DocumentAuditEvent): Promise<void>;
}

export interface DocumentPolicy {
  /** Largest accepted object. CHQ uses 25 MB, LYMB 4 MB — it is the app's decision. */
  maxBytes: number;
  /** When set, only these MIME types are accepted. */
  allowedMimeTypes?: readonly string[];
  /** When set, only these subject types may be linked. */
  subjectTypes?: readonly string[];
  uploadTtlSeconds: number;
  downloadTtlSeconds: number;
  /** A pending upload older than this cannot be completed. */
  pendingTtlSeconds: number;
  /** Storage key prefix for a scope. Must end with "/". */
  keyPrefix(scope: DocumentScope): string;
}

export const defaultDocumentPolicy: DocumentPolicy = {
  maxBytes: 25 * 1024 * 1024,
  uploadTtlSeconds: 300,
  downloadTtlSeconds: 300,
  pendingTtlSeconds: 30 * 60,
  keyPrefix: (scope) => `owners/${encodeURIComponent(scope.ownerKey)}/documents/`,
};
