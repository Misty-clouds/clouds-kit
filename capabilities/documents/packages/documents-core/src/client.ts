import {
  documentList,
  documentView,
  downloadLink,
  uploadTicket,
  type DocumentFilter,
  type DocumentList,
  type DocumentView,
  type DownloadLink,
  type PrepareUploadInput,
  type UploadTicket,
} from "./contracts.js";

/**
 * Client-side documents access, free of React so it can run in a Next.js
 * server component, a route handler, or a plain browser bundle.
 *
 * The toolkit never decides how an app reaches its API. The app supplies a
 * `request` function — typically a thin adapter over its own SDK — which owns
 * base URL, credentials, auth refresh and error normalization.
 */
export type DocumentsRequest = (input: {
  method: "GET" | "POST" | "DELETE";
  path: string;
  query?: Record<string, string>;
  body?: unknown;
}) => Promise<unknown>;

export type UploadBody = Blob | ArrayBuffer | Uint8Array;

export interface DocumentsTransport {
  list(filter?: DocumentFilter): Promise<DocumentList>;
  /** Added in 0.2.0. */
  get(id: string): Promise<DocumentView>;
  prepare(input: PrepareUploadInput): Promise<UploadTicket>;
  complete(id: string): Promise<DocumentView>;
  download(id: string): Promise<DownloadLink>;
  remove(id: string): Promise<void>;
  /** Sends bytes to the signed storage URL. This is storage, not the app API. */
  putObject(ticket: UploadTicket, body: UploadBody, signal?: AbortSignal): Promise<void>;
}

export async function defaultPutObject(ticket: UploadTicket, body: UploadBody, signal?: AbortSignal): Promise<void> {
  const response = await globalThis.fetch(ticket.url, {
    method: ticket.method,
    headers: ticket.headers,
    body: body as BodyInit,
    signal,
  });
  if (!response.ok) throw new Error(`Upload failed with status ${response.status}`);
}

function query(filter: DocumentFilter | undefined): Record<string, string> | undefined {
  if (!filter) return undefined;
  const entries = Object.entries(filter).filter(([, value]) => value !== undefined && value !== "");
  return entries.length ? Object.fromEntries(entries.map(([key, value]) => [key, String(value)])) : undefined;
}

export function createDocumentsTransport(options: {
  request: DocumentsRequest;
  /** Where the API mounted the documents routes. */
  basePath?: string;
  putObject?: DocumentsTransport["putObject"];
}): DocumentsTransport {
  const base = (options.basePath ?? "/documents").replace(/\/$/, "");
  const at = (id: string, suffix = "") => `${base}/${encodeURIComponent(id)}${suffix}`;
  const { request } = options;
  return {
    async list(filter) {
      return documentList.parse(await request({ method: "GET", path: base, query: query(filter) }));
    },
    async prepare(input) {
      return uploadTicket.parse(await request({ method: "POST", path: `${base}/uploads`, body: input }));
    },
    async get(id) {
      return documentView.parse(await request({ method: "GET", path: at(id) }));
    },
    async complete(id) {
      return documentView.parse(await request({ method: "POST", path: at(id, "/complete") }));
    },
    async download(id) {
      return downloadLink.parse(await request({ method: "GET", path: at(id, "/download") }));
    },
    async remove(id) {
      await request({ method: "DELETE", path: at(id) });
    },
    putObject: options.putObject ?? defaultPutObject,
  };
}

export interface UploadFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  body: UploadBody;
  subjectType?: string;
  subjectId?: string;
}

/** prepare → direct upload → complete. */
export async function uploadDocument(
  transport: DocumentsTransport,
  file: UploadFile,
  signal?: AbortSignal
): Promise<DocumentView> {
  const ticket = await transport.prepare({
    name: file.name,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    ...(file.subjectType ? { subjectType: file.subjectType, subjectId: file.subjectId } : {}),
  });
  await transport.putObject(ticket, file.body, signal);
  return transport.complete(ticket.id);
}

/** Hierarchical query keys. Pass the app's own root so invalidation stays inside its key tree. */
export function createDocumentKeys(root: readonly unknown[] = ["documents"]) {
  return {
    all: root,
    lists: () => [...root, "list"] as const,
    list: (filter: DocumentFilter = {}) => [...root, "list", filter] as const,
  };
}
export type DocumentKeys = ReturnType<typeof createDocumentKeys>;

/** Shared by `useDocuments` and server prefetching so both hit the same cache entry. */
export function documentsListOptions(transport: DocumentsTransport, keys: DocumentKeys, filter: DocumentFilter = {}) {
  return {
    queryKey: keys.list(filter),
    queryFn: () => transport.list(filter),
  };
}
