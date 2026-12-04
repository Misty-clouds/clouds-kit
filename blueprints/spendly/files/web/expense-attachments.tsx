"use client";
// Spendly, app-owned. An expense's attachments: documents whose subject is the expense. Uses only the
// generated documents hooks (lib/documents/hooks.ts).
import { useRef, type ChangeEvent } from "react";
import { describeAttachmentError, formatBytes, mimeTypeOf, expenseAttachmentsFilter, EXPENSE_SUBJECT } from "@/lib/attachments";
import { useDocumentDownload, useDocuments, useRemoveDocument, useUploadDocument } from "@/lib/documents/hooks";

export function ExpenseAttachments({ expenseId }: { expenseId: string }) {
  const documents = useDocuments(expenseAttachmentsFilter(expenseId));
  const upload = useUploadDocument();
  const remove = useRemoveDocument();
  const download = useDocumentDownload();
  const input = useRef<HTMLInputElement>(null);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    upload.reset();
    for (const file of files) {
      const done = await upload
        .mutateAsync({
          name: file.name,
          mimeType: mimeTypeOf(file.type),
          sizeBytes: file.size,
          body: file,
          subjectType: EXPENSE_SUBJECT,
          subjectId: expenseId,
        })
        .catch(() => undefined);
      if (!done) break;
    }
    if (input.current) input.current.value = "";
  }

  async function open(id: string) {
    // The signed link answers with Content-Disposition: attachment, so following it downloads the
    // file and the page stays where it is (no blank tab, no pop-up blocker).
    const link = await download.mutateAsync(id).catch(() => undefined);
    if (link) window.location.assign(link.url);
  }

  const error = upload.error ?? remove.error ?? download.error;

  return (
    <div className="attachments">
      <div className="attachments-header">
        <strong>Receipts</strong>
        <label className="button secondary attachments-upload" aria-disabled={upload.isPending || undefined}>
          {upload.isPending ? "Uploading…" : "Upload files"}
          <input ref={input} type="file" multiple hidden disabled={upload.isPending} onChange={(event) => void choose(event)} />
        </label>
      </div>

      {error ? <p role="alert">{describeAttachmentError(error)}</p> : null}

      {documents.isPending ? (
        <p className="muted">Loading files…</p>
      ) : documents.isError ? (
        <p role="alert">{describeAttachmentError(documents.error)}</p>
      ) : documents.data.items.length === 0 ? (
        <p className="muted">No files attached yet.</p>
      ) : (
        <ul className="attachment-list">
          {documents.data.items.map((doc) => (
            <li key={doc.id}>
              <span className="attachment-name">{doc.name}</span>
              <span className="muted">{formatBytes(doc.sizeBytes)}</span>
              <span className="muted">{new Date(doc.uploadedAt ?? doc.createdAt).toLocaleDateString()}</span>
              <span className="attachment-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={download.isPending && download.variables === doc.id}
                  onClick={() => void open(doc.id)}
                >
                  Download
                </button>
                <button
                  type="button"
                  className="secondary danger"
                  disabled={remove.isPending && remove.variables === doc.id}
                  onClick={() => remove.mutate(doc.id)}
                >
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
