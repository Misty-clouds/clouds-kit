// Created by CloudsKit (records-next {{module.version}}).
// Project-owned: upgrades never modify this file. It decides how records requests reach this app's API.
{{#if profile.web.transport=custom}}
// The app's own API client owns base URL, credentials and errors. It must throw RecordsRequestError
// (from ./client) for non-2xx answers so the hooks can show field errors.
export { recordsRequest } from "{{profile.web.requestImport}}";
{{else}}
import { RecordsRequestError, type RecordsRequest } from "./client";

/** Cookie-authenticated browser requests to the API at {{profile.web.apiBaseEnv}}. */
export const recordsRequest: RecordsRequest = async ({ method, path, body }) => {
  const base = process.env.{{profile.web.apiBaseEnv}} ?? "";
  const response = await fetch(base + path, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new RecordsRequestError(response.status, parsed);
  return parsed;
};
{{/if}}
