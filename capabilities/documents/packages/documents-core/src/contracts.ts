import { z } from "zod";

/**
 * documents.http/v1 — the wire contract shared by every documents integration.
 *
 * TypeScript integrations import these schemas. Dart integrations are generated
 * to the same shape and are proven against `contract/fixtures/*.json`, so a
 * change here is a contract change: bump the contract id and both clients.
 */
export const DOCUMENTS_CONTRACT = "documents.http/v1" as const;

export const documentKinds = [
  "pdf",
  "image",
  "video",
  "audio",
  "document",
  "spreadsheet",
  "presentation",
  "archive",
  "text",
  "other",
] as const;
export type DocumentKind = (typeof documentKinds)[number];

const id = z.string().uuid();
const mimeType = z
  .string()
  .min(3)
  .max(150)
  .regex(/^[\w.+-]+\/[\w.+-]+$/, "Use a type/subtype MIME type");
const subjectType = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_.-]*$/, "Use a lower-case subject type");

/** A file name the API will store. Path separators and control characters are rejected. */
export const documentName = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    (value) => ![...value].some((c) => c.charCodeAt(0) < 32 || c === "\x7f" || c === "/" || c === "\\"),
    "File names cannot contain path separators or control characters"
  );

export const prepareUploadInput = z
  .object({
    name: documentName,
    mimeType,
    sizeBytes: z.number().int().min(1),
    subjectType: subjectType.optional(),
    subjectId: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine((v) => (v.subjectType === undefined) === (v.subjectId === undefined), {
    message: "subjectType and subjectId must be provided together",
    path: ["subjectId"],
  });

export const uploadTicket = z.object({
  id,
  method: z.literal("PUT"),
  url: z.string().url(),
  headers: z.record(z.string(), z.string()),
  expiresAt: z.string().datetime(),
});

export const documentView = z.object({
  id,
  name: z.string(),
  mimeType: z.string(),
  kind: z.enum(documentKinds),
  sizeBytes: z.number().int().nonnegative(),
  subjectType: z.string().nullable(),
  subjectId: z.string().nullable(),
  version: z.number().int().min(1),
  createdAt: z.string().datetime(),
  uploadedAt: z.string().datetime().nullable(),
});

export const documentFilter = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().max(200).optional(),
    kind: z.enum(documentKinds).optional(),
    subjectType: subjectType.optional(),
    subjectId: z.string().min(1).max(128).optional(),
    sortBy: z.enum(["createdAt", "name", "sizeBytes"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
  })
  .strict();

export const documentList = z.object({
  items: z.array(documentView),
  total: z.number().int().nonnegative(),
  page: z.number().int().min(1),
  pages: z.number().int().min(1),
});

export const downloadLink = z.object({
  url: z.string().url(),
  expiresAt: z.string().datetime(),
});

export type PrepareUploadInput = z.infer<typeof prepareUploadInput>;
export type UploadTicket = z.infer<typeof uploadTicket>;
export type DocumentView = z.infer<typeof documentView>;
export type DocumentFilter = z.infer<typeof documentFilter>;
export type DocumentList = z.infer<typeof documentList>;
export type DownloadLink = z.infer<typeof downloadLink>;

/** Route table, relative to the integration's mount path (default `/documents`). */
export const documentRoutes = {
  list: { method: "GET", path: "" },
  get: { method: "GET", path: "/:id" },
  prepare: { method: "POST", path: "/uploads" },
  complete: { method: "POST", path: "/:id/complete" },
  download: { method: "GET", path: "/:id/download" },
  remove: { method: "DELETE", path: "/:id" },
} as const;
