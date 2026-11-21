"use client";
// Example created by Clouds Kit ({{blueprint.id}} {{blueprint.version}}). App-owned and unbranded:
// restyle it with your design system or delete it. It is never upgraded.
import { useDocuments } from "{{profile.web.importAlias}}{{profile.paths.webLib}}/documents/hooks";

export default function DocumentsPage() {
  const documents = useDocuments({ limit: 20 });
  return (
    <main>
      <h1>Documents</h1>
      {documents.isPending ? (
        <p>Loading…</p>
      ) : documents.isError ? (
        <p role="alert">Could not load documents: {documents.error.message}</p>
      ) : documents.data.items.length === 0 ? (
        <p>No documents yet.</p>
      ) : (
        <ul>
          {documents.data.items.map((document) => (
            <li key={document.id}>
              {document.name} — {document.kind}, {document.sizeBytes} bytes
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
