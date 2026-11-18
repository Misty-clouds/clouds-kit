import { strict as assert } from "node:assert";
import { test } from "node:test";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { createDocumentKeys, documentsListOptions, type DocumentsTransport } from "./client.js";
import type { DocumentList, DocumentView } from "./contracts.js";
import { removeDocumentMutationOptions } from "./react.js";

const view = (id: string, name: string): DocumentView => ({
  id,
  name,
  mimeType: "application/pdf",
  kind: "pdf",
  sizeBytes: 1,
  subjectType: null,
  subjectId: null,
  version: 1,
  createdAt: "2026-11-18T10:00:00.000Z",
  uploadedAt: "2026-11-18T10:00:00.000Z",
});

function setup(removeImpl: (id: string) => Promise<void>) {
  let server: DocumentList = { items: [view("a", "A"), view("b", "B")], total: 2, page: 1, pages: 1 };
  const transport = {
    list: async () => server,
    remove: async (id: string) => {
      await removeImpl(id);
      server = { ...server, items: server.items.filter((item) => item.id !== id), total: server.total - 1 };
    },
  } as unknown as DocumentsTransport;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const keys = createDocumentKeys(["app", "documents"]);
  return { client, keys, transport };
}

test("prefetch and the list hook share one cache entry", async () => {
  const { client, keys, transport } = setup(async () => {});
  await client.prefetchQuery(documentsListOptions(transport, keys, { page: 1 }));
  assert.equal(client.getQueryData<DocumentList>(keys.list({ page: 1 }))?.total, 2);
});

test("remove is optimistic and reconciles on success", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { client, keys, transport } = setup(() => gate);
  await client.prefetchQuery(documentsListOptions(transport, keys));
  const observer = new MutationObserver(client, removeDocumentMutationOptions(client, transport, keys));
  const pending = observer.mutate("a");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(client.getQueryData<DocumentList>(keys.list())?.items.map((i) => i.id), ["b"], "removed before the server answers");
  release();
  await pending;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(client.getQueryData<DocumentList>(keys.list())?.total, 1);
});

test("remove rolls back when the server refuses", async () => {
  const { client, keys, transport } = setup(async () => {
    throw new Error("403");
  });
  await client.prefetchQuery(documentsListOptions(transport, keys));
  const observer = new MutationObserver(client, removeDocumentMutationOptions(client, transport, keys));
  await assert.rejects(observer.mutate("a"), /403/);
  assert.deepEqual(client.getQueryData<DocumentList>(keys.list())?.items.map((i) => i.id), ["a", "b"]);
});
