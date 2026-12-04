"use client";
// Created by CloudsKit (records-next 0.1.0) because you passed --set page=example.
// Project-owned and unbranded: restyle it with your design system or delete it. Upgrades never touch it.
// The table and the form are built from FIELDS, so they follow the field spec.
import { Fragment, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ExpenseAttachments } from "@/components/expense-attachments";
import { describeAttachmentError, removeExpenseAttachments } from "@/lib/attachments";
import { documentKeys } from "@/lib/documents/keys";
import { documentsTransport } from "@/lib/documents/transport";
import { RecordsRequestError } from "@/lib/expenses/client";
import { FIELDS, RESOURCE } from "@/lib/expenses/fields";
import {
  useCreateRecord,
  useDeleteRecord,
  useRecords,
  useUpdateRecord,
} from "@/lib/expenses/hooks";
import {
  fieldLabel,
  singular,
  type FieldSpec,
  type FieldValue,
  type RecordValues,
  type RecordView,
} from "@/lib/expenses/model";

type Draft = Record<string, string | boolean>;

const title = RESOURCE.charAt(0).toUpperCase() + RESOURCE.slice(1);
const one = singular(RESOURCE);

function emptyDraft(): Draft {
  return Object.fromEntries(FIELDS.map((field) => [field.name, field.type === "boolean" ? false : ""]));
}

function draftOf(record: RecordView): Draft {
  return Object.fromEntries(
    FIELDS.map((field) => {
      const value = record[field.name];
      return [field.name, field.type === "boolean" ? value === true : value === null || value === undefined ? "" : String(value)];
    })
  );
}

/** Form text → JSON values. Bad numbers go through as text so the API explains what is wrong. */
function valuesOf(draft: Draft): RecordValues {
  const values: RecordValues = {};
  for (const field of FIELDS) {
    const raw = draft[field.name];
    if (field.type === "boolean") values[field.name] = raw === true;
    else if (raw === "") values[field.name] = null;
    else if (field.type === "number" && Number.isFinite(Number(raw))) values[field.name] = Number(raw);
    else values[field.name] = String(raw);
  }
  return values;
}

function display(field: FieldSpec, value: FieldValue | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  if (field.type === "date") return new Date(`${value}T00:00:00`).toLocaleDateString();
  if (field.type === "number") return Number(value).toLocaleString();
  return String(value);
}

function describe(error: unknown): string {
  if (error instanceof RecordsRequestError && error.statusCode === 401) return "Your session ended. Sign in again.";
  return error instanceof Error ? error.message : "Something went wrong.";
}

export default function RecordsPage() {
  const records = useRecords();
  const create = useCreateRecord();
  const update = useUpdateRecord();
  const remove = useDeleteRecord();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [cleanupError, setCleanupError] = useState<unknown>(null);
  const queryClient = useQueryClient();

  /** Attachments go first, so deleting an expense never leaves orphaned files behind. */
  async function deleteExpense(id: string) {
    setCleanupError(null);
    remove.reset();
    setDeleting(id);
    try {
      await removeExpenseAttachments(documentsTransport, id);
    } catch (error) {
      // Keep the expense if its files could not be removed (unless it simply has none to list).
      setCleanupError(error);
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: documentKeys.all });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: documentKeys.all });
    if (expanded === id) setExpanded(null);
    remove.mutate(id, { onSettled: () => setDeleting(null) });
  }

  const saving = editing === "new" ? create : update;
  const fieldErrors = saving.error instanceof RecordsRequestError ? saving.error.fieldErrors : {};

  function open(record?: RecordView) {
    create.reset();
    update.reset();
    setEditing(record ? record.id : "new");
    setDraft(record ? draftOf(record) : emptyDraft());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const values = valuesOf(draft);
    const done =
      editing === "new"
        ? await create.mutateAsync(values).catch(() => undefined)
        : await update.mutateAsync({ id: editing!, values }).catch(() => undefined);
    if (done) setEditing(null);
  }

  return (
    <main>
      <header className="page-header">
        <div>
          <h1>{title}</h1>
          <p className="muted">Only you can see your {RESOURCE}.</p>
        </div>
        {editing === null ? (
          <button type="button" onClick={() => open()}>
            New {one}
          </button>
        ) : null}
      </header>

      {editing !== null ? (
        <form className="card" onSubmit={(event) => void submit(event)} style={{ display: "grid", gap: 14, marginBottom: 24 }}>
          <h2>{editing === "new" ? `New ${one}` : `Edit ${one}`}</h2>
          {saving.error && !Object.keys(fieldErrors).length ? <p role="alert">{describe(saving.error)}</p> : null}
          {FIELDS.map((field) => {
            const error = fieldErrors[field.name]?.[0];
            const label = `${fieldLabel(field.name)}${field.optional ? " (optional)" : ""}`;
            if (field.type === "boolean") {
              return (
                <label key={field.name} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={draft[field.name] === true}
                    onChange={(event) => setDraft({ ...draft, [field.name]: event.target.checked })}
                  />
                  {label}
                  {error ? <span className="field-error">{error}</span> : null}
                </label>
              );
            }
            return (
              <label key={field.name}>
                {label}
                <input
                  type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
                  step={field.type === "number" ? "any" : undefined}
                  value={String(draft[field.name] ?? "")}
                  required={!field.optional}
                  aria-invalid={error ? true : undefined}
                  onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })}
                />
                {error ? <span className="field-error">{error}</span> : null}
              </label>
            );
          })}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" disabled={saving.isPending}>
              {saving.isPending ? "Saving…" : editing === "new" ? `Add ${one}` : "Save changes"}
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {remove.error ? <p role="alert">{describe(remove.error)}</p> : null}
      {cleanupError ? (
        <p role="alert">Could not remove the expense's attachments, so the expense was kept: {describeAttachmentError(cleanupError)}</p>
      ) : null}

      {records.isPending ? (
        <p className="muted">Loading…</p>
      ) : records.isError ? (
        <p role="alert">{describe(records.error)}</p>
      ) : records.data.length === 0 ? (
        <section className="empty">
          <p>No {RESOURCE} yet.</p>
          <p className="muted">Add your first {one} to see it here.</p>
        </section>
      ) : (
        <table>
          <thead>
            <tr>
              {FIELDS.map((field) => (
                <th key={field.name}>{fieldLabel(field.name)}</th>
              ))}
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {records.data.map((record) => (
              <Fragment key={record.id}>
              <tr>
                {FIELDS.map((field) => (
                  <td key={field.name}>
                    {field.type === "boolean" ? (
                      <input
                        type="checkbox"
                        aria-label={fieldLabel(field.name)}
                        checked={record[field.name] === true}
                        onChange={(event) => update.mutate({ id: record.id, values: { [field.name]: event.target.checked } })}
                      />
                    ) : (
                      display(field, record[field.name])
                    )}
                  </td>
                ))}
                <td className="actions">
                  <button
                    type="button"
                    className="secondary"
                    aria-expanded={expanded === record.id}
                    onClick={() => setExpanded(expanded === record.id ? null : record.id)}
                  >
                    {expanded === record.id ? "Hide receipts" : "Receipts"}
                  </button>
                  <button type="button" className="secondary" onClick={() => open(record)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="secondary danger"
                    disabled={deleting === record.id}
                    onClick={() => void deleteExpense(record.id)}
                  >
                    {deleting === record.id ? "Deleting…" : "Delete"}
                  </button>
                </td>
              </tr>
              {expanded === record.id ? (
                <tr className="attachments-row">
                  <td colSpan={FIELDS.length + 1}>
                    <ExpenseAttachments expenseId={record.id} />
                  </td>
                </tr>
              ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
