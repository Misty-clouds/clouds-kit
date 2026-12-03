"use client";
// Created by Clouds Kit (documents-next {{module.version}}) because you passed --set page=example.
// Project-owned and unbranded: restyle it with your design system or delete it. Upgrades never touch it.
import { useRef, useState } from "react";
import {
  useDocumentDownload,
  useDocuments,
  useRemoveDocument,
  useUploadDocument,
} from "{{profile.web.importAlias}}{{profile.paths.webLib}}/documents/hooks";

function describe(error: unknown): string {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  if (status === 401) return "Sign in to see your documents.";
  if (status === 503) return "File storage is not configured yet: set the DOCUMENTS_S3_* variables in the API's .env.";
  return error instanceof Error ? error.message : "Something went wrong.";
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentsPage() {
  const [page, setPage] = useState(1);
  const documents = useDocuments({ page, limit: 20 });
  const upload = useUploadDocument();
  const remove = useRemoveDocument();
  const download = useDocumentDownload();
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    await upload.mutateAsync({ name: file.name, mimeType: file.type || "application/octet-stream", sizeBytes: file.size, body: file }).catch(() => undefined);
    if (input.current) input.current.value = "";
  }

  async function open(id: string) {
    const link = await download.mutateAsync(id).catch(() => undefined);
    if (link) window.open(link.url, "_blank", "noopener");
  }

  const failure = upload.error ?? remove.error ?? download.error;

  return (
    <main>
      <header className="page-header">
        <div>
          <h1>Documents</h1>
          <p className="muted">Private files, uploaded straight to storage with signed links.</p>
        </div>
        <label className="button">
          {upload.isPending ? "Uploading…" : "Upload a file"}
          <input ref={input} type="file" hidden disabled={upload.isPending} onChange={(event) => void onFile(event.target.files?.[0])} />
        </label>
      </header>

      {failure ? <p role="alert">{describe(failure)}</p> : null}

      {documents.isPending ? (
        <p className="muted">Loading…</p>
      ) : documents.isError ? (
        <p role="alert">{describe(documents.error)}</p>
      ) : documents.data.items.length === 0 ? (
        <section className="empty">
          <p>No documents yet.</p>
          <p className="muted">Upload a file to see it here.</p>
        </section>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Size</th>
                <th>Uploaded</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {documents.data.items.map((document) => (
                <tr key={document.id}>
                  <td>{document.name}</td>
                  <td>{document.kind}</td>
                  <td>{formatSize(document.sizeBytes)}</td>
                  <td>{document.uploadedAt ? new Date(document.uploadedAt).toLocaleString() : "Pending"}</td>
                  <td className="actions">
                    <button type="button" className="secondary" onClick={() => void open(document.id)}>
                      Open
                    </button>
                    <button type="button" className="secondary danger" onClick={() => remove.mutate(document.id)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {documents.data.pages > 1 ? (
            <nav className="pager">
              <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span className="muted">
                Page {documents.data.page} of {documents.data.pages}
              </span>
              <button type="button" className="secondary" disabled={page >= documents.data.pages} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </nav>
          ) : null}
        </>
      )}
    </main>
  );
}
