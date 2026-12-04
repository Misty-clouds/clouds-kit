// Created by the CloudsKit toolkit (documents-next 0.2.0).
// Project-owned: upgrades never modify this file. It decides how documents
// requests reach this app's API.
import { createDocumentsTransport } from "@cloudskit/documents-core/client";
import type { DocumentsRequest } from "@cloudskit/documents-core/client";

export class DocumentsRequestError extends Error {
  constructor(
    readonly statusCode: number,
    readonly body: unknown
  ) {
    super(
      typeof body === "object" && body && "message" in body ? String((body as { message: unknown }).message) : `HTTP ${statusCode}`
    );
    this.name = "DocumentsRequestError";
  }
}

/** Cookie-authenticated browser requests to the API at NEXT_PUBLIC_API_URL. */
const documentsRequest: DocumentsRequest = async ({ method, path, query, body }) => {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "";
  const response = await fetch(base + path + (query ? `?${new URLSearchParams(query)}` : ""), {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new DocumentsRequestError(response.status, parsed);
  return parsed;
};

export const documentsTransport = createDocumentsTransport({
  request: documentsRequest,
  basePath: "/documents",
});
