import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { DocumentsTransport } from "@cloudskit/documents-core/client";
import { describeAttachmentError, formatBytes, mimeTypeOf, removeExpenseAttachments } from "../lib/attachments";

test("formatBytes: human-readable sizes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1536), "1.5 KB");
  assert.equal(formatBytes(20 * 1024 * 1024), "20 MB");
});

test("mimeTypeOf: falls back when the browser gives no type", () => {
  assert.equal(mimeTypeOf("application/pdf"), "application/pdf");
  assert.equal(mimeTypeOf(""), "application/octet-stream");
});

test("describeAttachmentError: 503 means storage is not configured", () => {
  assert.equal(describeAttachmentError(Object.assign(new Error("HTTP 503"), { statusCode: 503 })), "File storage isn't configured.");
  assert.equal(describeAttachmentError(new Error("boom")), "boom");
});

test("removeExpenseAttachments: removes every page of the expense's files", async () => {
  const all = Array.from({ length: 3 }, (_, i) => ({ id: `d${i}` }));
  const removed: string[] = [];
  const filters: unknown[] = [];
  const transport = {
    list: async (filter: { page?: number }) => {
      filters.push(filter);
      const page = filter.page ?? 1;
      return { items: all.slice((page - 1) * 2, page * 2), total: all.length, page, pages: 2 };
    },
    remove: async (id: string) => {
      removed.push(id);
    },
  } as unknown as DocumentsTransport;
  assert.equal(await removeExpenseAttachments(transport, "t1"), 3);
  assert.deepEqual(removed, ["d0", "d1", "d2"]);
  assert.ok(filters.every((f) => (f as { subjectType: string; subjectId: string }).subjectType === "expense" && (f as { subjectId: string }).subjectId === "t1"));
});
