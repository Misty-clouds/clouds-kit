// Spendly, app-owned. Expense attachments are documents (the documents capability) whose subject is a
// expense record (the records capability). Pure helpers here so they are unit-tested
// (test/attachments.test.ts) without React.
import type { DocumentsTransport } from "@cloudskit/documents-core/client";

/** The subject type the API scopes expense attachments under. */
export const EXPENSE_SUBJECT = "expense";

export function expenseAttachmentsFilter(expenseId: string) {
  return { subjectType: EXPENSE_SUBJECT, subjectId: expenseId, sortBy: "createdAt" as const, sortOrder: "desc" as const, limit: 100 };
}

/** 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** Browsers leave File.type empty for unknown extensions; the API wants a type/subtype. */
export function mimeTypeOf(type: string): string {
  return /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
}

function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error && "statusCode" in error) {
    const status = (error as { statusCode: unknown }).statusCode;
    return typeof status === "number" ? status : undefined;
  }
  return undefined;
}

/** A user-facing message for a documents error (DocumentsRequestError carries statusCode). */
export function describeAttachmentError(error: unknown): string {
  const status = statusOf(error);
  if (status === 503) return "File storage isn't configured.";
  if (status === 401) return "Your session ended. Sign in again.";
  if (status === 404) return "That file no longer exists.";
  if (status === 413) return "That file is too large.";
  return error instanceof Error && error.message ? error.message : "Something went wrong with the file.";
}

/** Removes every attachment of an expense (all pages), so deleting an expense leaves no orphaned files. */
export async function removeExpenseAttachments(transport: DocumentsTransport, expenseId: string): Promise<number> {
  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const list = await transport.list({ ...expenseAttachmentsFilter(expenseId), page });
    ids.push(...list.items.map((item) => item.id));
    if (page >= list.pages || list.items.length === 0) break;
  }
  for (const id of ids) await transport.remove(id);
  return ids.length;
}
