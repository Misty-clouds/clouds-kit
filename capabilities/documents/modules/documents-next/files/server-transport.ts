// Created by the Cloudstech toolkit (documents-next {{module.version}}).
// Project-owned: upgrades never modify this file. Server-side transport for
// RSC prefetching: forwards the signed-in user's cookies to the API.
import "server-only";
import { cookies } from "next/headers";
import { createDocumentsTransport, type DocumentsTransport } from "@cloudstech/documents-core/client";

export async function createServerDocumentsTransport(): Promise<DocumentsTransport> {
  const cookieHeader = (await cookies()).toString();
  const base = process.env.{{profile.web.apiBaseEnv}} ?? "";
  return createDocumentsTransport({
    basePath: "/{{options.route}}",
    request: async ({ method, path, query, body }) => {
      const response = await fetch(base + path + (query ? `?${new URLSearchParams(query)}` : ""), {
        method,
        cache: "no-store",
        headers: { cookie: cookieHeader, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`Documents request failed with status ${response.status}`);
      const text = await response.text();
      return text ? JSON.parse(text) : undefined;
    },
    putObject: () => Promise.reject(new Error("Uploads run in the browser")),
  });
}
