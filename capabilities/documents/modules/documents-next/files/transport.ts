// Created by the Cloudstech toolkit (documents-next {{module.version}}).
// Project-owned: upgrades never modify this file. It decides how documents
// requests reach this app's API.
import { createDocumentsTransport } from "@cloudstech/documents-core/client";
{{#if profile.web.transport=custom}}
// The app's own API client owns base URL, credentials, refresh and errors.
import { documentsRequest } from "{{profile.web.requestImport}}";
{{/if}}
{{#if profile.web.transport=fetch}}
import type { DocumentsRequest } from "@cloudstech/documents-core/client";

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

/** Cookie-authenticated browser requests to the API at {{profile.web.apiBaseEnv}}. */
const documentsRequest: DocumentsRequest = async ({ method, path, query, body }) => {
  const base = process.env.{{profile.web.apiBaseEnv}} ?? "";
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
{{/if}}

export const documentsTransport = createDocumentsTransport({
  request: documentsRequest,
  basePath: "/{{options.route}}",
});
