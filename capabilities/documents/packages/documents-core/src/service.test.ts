import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DocumentNotFoundError,
  DocumentValidationError,
  DocumentsService,
  MemoryDocumentRecords,
  MemoryObjectStorage,
  StorageUnavailableError,
  documentKind,
  documentList,
  documentView,
  downloadLink,
  prepareUploadInput,
  uploadTicket,
  type DocumentAuditEvent,
} from "./index.js";
import { createDocumentKeys, createDocumentsTransport, uploadDocument, type DocumentsRequest } from "./client.js";

const acme = { ownerKey: "acme", actorId: "user-1" };
const globex = { ownerKey: "globex", actorId: "user-2" };

function setup(overrides: { now?: () => Date; maxBytes?: number } = {}) {
  const records = new MemoryDocumentRecords();
  const storage = new MemoryObjectStorage();
  const events: DocumentAuditEvent[] = [];
  let n = 0;
  const service = new DocumentsService({
    records,
    storage,
    audit: { record: async (_scope, event) => void events.push(event) },
    policy: overrides.maxBytes ? { maxBytes: overrides.maxBytes } : undefined,
    now: overrides.now,
    newId: () => `00000000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
  });
  return { records, storage, service, events };
}

const pdf = { name: "Brief.pdf", mimeType: "application/pdf", sizeBytes: 100 };

test("two-phase upload: pending is invisible, complete verifies the object", async () => {
  const { service, storage, events } = setup();
  const ticket = await service.prepare(acme, pdf);
  uploadTicket.parse(ticket);
  assert.equal(ticket.headers["If-None-Match"], "*");
  assert.equal((await service.list(acme)).total, 0, "pending uploads are not listed");

  await assert.rejects(service.complete(acme, ticket.id), DocumentValidationError, "missing object");
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 99, contentType: "application/pdf" });
  await assert.rejects(service.complete(acme, ticket.id), /does not match/);
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });

  const view = await service.complete(acme, ticket.id);
  documentView.parse(view);
  assert.equal(view.kind, "pdf");
  assert.deepEqual(await service.complete(acme, ticket.id), view, "complete is idempotent");
  const list = await service.list(acme);
  documentList.parse(list);
  assert.equal(list.total, 1);
  assert.deepEqual(
    events.map((event) => event.action),
    ["document.upload_requested", "document.create"]
  );
});

test("scope isolation: another owner cannot see, complete, download or delete", async () => {
  const { service, storage } = setup();
  const ticket = await service.prepare(acme, pdf);
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });
  await assert.rejects(service.complete(globex, ticket.id), DocumentNotFoundError);
  await assert.rejects(service.complete({ ...acme, actorId: "someone-else" }, ticket.id), DocumentNotFoundError);
  await service.complete(acme, ticket.id);
  await assert.rejects(service.download(globex, ticket.id), DocumentNotFoundError);
  await assert.rejects(service.remove(globex, ticket.id), DocumentNotFoundError);
  assert.equal((await service.list(globex)).total, 0);
  downloadLink.parse(await service.download(acme, ticket.id));
});

test("validation, policy limits and expiry", async () => {
  let clock = new Date("2026-11-18T10:00:00Z");
  const { service, storage } = setup({ now: () => clock, maxBytes: 1000 });
  await assert.rejects(service.prepare(acme, { ...pdf, sizeBytes: 1001 }), /too large/);
  await assert.rejects(service.prepare(acme, { ...pdf, name: "../etc/passwd" }), DocumentValidationError);
  await assert.rejects(service.prepare(acme, { ...pdf, subjectType: "project" }), DocumentValidationError);
  await assert.rejects(service.prepare(acme, { ...pdf, extra: true }), DocumentValidationError);
  const ticket = await service.prepare(acme, pdf);
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });
  clock = new Date(clock.getTime() + 31 * 60 * 1000);
  await assert.rejects(service.complete(acme, ticket.id), /expired/);
});

test("soft delete hides the document and audits", async () => {
  const { service, storage, events } = setup();
  const ticket = await service.prepare(acme, pdf);
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });
  await service.complete(acme, ticket.id);
  await service.remove(acme, ticket.id);
  await assert.rejects(service.remove(acme, ticket.id), DocumentNotFoundError);
  await assert.rejects(service.download(acme, ticket.id), DocumentNotFoundError);
  assert.equal(events.at(-1)?.action, "document.delete");
});

test("unconfigured storage fails closed with a storage error", async () => {
  const service = new DocumentsService({ records: new MemoryDocumentRecords(), storage: undefined });
  await assert.rejects(service.prepare(acme, pdf), StorageUnavailableError);
});

test("filters: search, kind, subject, pagination", async () => {
  const { service, storage } = setup();
  const files = [
    { name: "a.pdf", mimeType: "application/pdf", sizeBytes: 1 },
    { name: "b.csv", mimeType: "text/csv", sizeBytes: 2, subjectType: "project", subjectId: "p1" },
    { name: "c.png", mimeType: "image/png", sizeBytes: 3, subjectType: "project", subjectId: "p1" },
  ];
  for (const file of files) {
    const ticket = await service.prepare(acme, file);
    storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: file.sizeBytes, contentType: file.mimeType });
    await service.complete(acme, ticket.id);
  }
  assert.equal((await service.list(acme, { kind: "spreadsheet" })).items[0]?.name, "b.csv");
  assert.equal((await service.list(acme, { subjectType: "project", subjectId: "p1" })).total, 2);
  assert.equal((await service.list(acme, { search: "c." })).total, 1);
  const page = await service.list(acme, { limit: "2", page: "2", sortBy: "name", sortOrder: "asc" });
  assert.deepEqual([page.page, page.pages, page.items[0]?.name], [2, 2, "c.png"]);
});

test("documentKind classification", () => {
  assert.equal(documentKind("text/csv"), "spreadsheet");
  assert.equal(documentKind("text/plain"), "text");
  assert.equal(documentKind("application/json"), "text");
  assert.equal(documentKind("application/octet-stream"), "other");
});

test("contract fixtures parse against the schemas", () => {
  const fixture = (name: string) =>
    JSON.parse(readFileSync(new URL(`../../../contract/fixtures/${name}.json`, import.meta.url), "utf8"));
  prepareUploadInput.parse(fixture("prepare-upload-input"));
  uploadTicket.parse(fixture("upload-ticket"));
  documentView.parse(fixture("document-view"));
  documentList.parse(fixture("document-list"));
  downloadLink.parse(fixture("download-link"));
});

test("client transport: routes, query encoding, response validation, upload sequence", async () => {
  const { service, storage } = setup();
  const calls: string[] = [];
  const request: DocumentsRequest = async ({ method, path, query, body }) => {
    calls.push(`${method} ${path}${query ? "?" + new URLSearchParams(query) : ""}`);
    if (method === "POST" && path === "/api/documents/uploads") return service.prepare(acme, body);
    const complete = path.match(/^\/api\/documents\/(.+)\/complete$/);
    if (complete) return service.complete(acme, decodeURIComponent(complete[1]!));
    if (method === "GET" && path === "/api/documents") return service.list(acme, query);
    throw new Error("unexpected " + path);
  };
  const transport = createDocumentsTransport({
    request,
    basePath: "/api/documents/",
    putObject: async (ticket) => {
      storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });
    },
  });
  const view = await uploadDocument(transport, { ...pdf, body: new Uint8Array(100) });
  assert.equal(view.name, "Brief.pdf");
  assert.equal((await transport.list({ search: "Brief", page: 1 })).total, 1);
  assert.deepEqual(calls.map((call) => call.split(" ")[0]), ["POST", "POST", "GET"]);
  assert.ok(calls[2]!.endsWith("?search=Brief&page=1"));
  await assert.rejects(
    createDocumentsTransport({ request: async () => ({ nope: true }) }).list(),
    /invalid|expected/i,
    "malformed API responses are rejected"
  );
  const keys = createDocumentKeys(["app", "documents"]);
  assert.deepEqual(keys.list({ page: 2 }), ["app", "documents", "list", { page: 2 }]);
});

test("malformed ids are not found and never reach persistence", async () => {
  const { service, records } = setup();
  const calls: string[] = [];
  const original = records.get.bind(records);
  records.get = async (...args) => {
    calls.push(args[1]);
    return original(...args);
  };
  for (const bad of ["1 or 1=1", "../x", ""]) {
    await assert.rejects(service.download(acme, bad), DocumentNotFoundError);
    await assert.rejects(service.complete(acme, bad), DocumentNotFoundError);
    await assert.rejects(service.remove(acme, bad), DocumentNotFoundError);
  }
  assert.deepEqual(calls, []);
});

test("get returns one uploaded document in scope (0.2.0)", async () => {
  const { service, storage } = setup();
  const ticket = await service.prepare(acme, pdf);
  await assert.rejects(service.get(acme, ticket.id), DocumentNotFoundError, "pending is not readable");
  storage.put(`owners/acme/documents/${ticket.id}`, { sizeBytes: 100, contentType: "application/pdf" });
  await service.complete(acme, ticket.id);
  assert.equal((await service.get(acme, ticket.id)).name, "Brief.pdf");
  await assert.rejects(service.get(globex, ticket.id), DocumentNotFoundError);
});
