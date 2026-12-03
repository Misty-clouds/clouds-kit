// records.http/v1: the field spec, record shape and validation shared by every records module.
// Framework-free and dependency-free. Release inlines this file into each module (@kit-include).

export type FieldType = "string" | "number" | "boolean" | "date";

/** One field of the resource, parsed from a spec like `title:string,due:date?`. */
export interface FieldSpec {
  name: string;
  type: FieldType;
  optional: boolean;
}

export type FieldValue = string | number | boolean | null;

/** Field values keyed by field name. Optional fields are `null` when empty. */
export type RecordValues = Record<string, FieldValue>;

/** A record as the API returns it: its fields plus id and timestamps. Never the owner. */
export interface RecordView {
  id: string;
  createdAt: string;
  updatedAt: string;
  [field: string]: FieldValue;
}

export interface RecordList {
  items: RecordView[];
}

/** Names the API sets itself; a field may not use them. */
export const RESERVED_FIELDS = ["id", "ownerId", "createdAt", "updatedAt"];

const FIELD_TYPES: readonly FieldType[] = ["string", "number", "boolean", "date"];
const FIELD_PATTERN = /^([a-z][a-zA-Z0-9]*):([a-z]+)(\?)?$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Longest accepted string value, in characters. */
export const MAX_STRING_LENGTH = 10000;

/** Parses `name:type[?],…`. Throws on a malformed, duplicate or reserved field. */
export function parseFields(spec: string): FieldSpec[] {
  const fields: FieldSpec[] = [];
  for (const part of spec.split(",")) {
    const match = FIELD_PATTERN.exec(part.trim());
    if (!match) throw new Error(`Invalid field "${part.trim()}": use name:type or name:type? (types: ${FIELD_TYPES.join(", ")})`);
    const [, name, type, optional] = match as unknown as [string, string, string, string | undefined];
    if (!FIELD_TYPES.includes(type as FieldType)) throw new Error(`Field ${name}: unknown type ${type} (use ${FIELD_TYPES.join(", ")})`);
    if (RESERVED_FIELDS.includes(name)) throw new Error(`Field ${name}: the name is reserved`);
    if (fields.some((field) => field.name === name)) throw new Error(`Field ${name} is declared twice`);
    fields.push({ name, type: type as FieldType, optional: optional === "?" });
  }
  return fields;
}

/** True for a real calendar date written as yyyy-mm-dd. */
export function isIsoDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export type ValidationResult =
  | { ok: true; values: RecordValues }
  | { ok: false; message: string; fieldErrors: Record<string, string[]> };

/**
 * Checks a request body against the fields. `create` needs every required field and fills
 * missing optional ones with null; `update` checks only the fields present. Strings are trimmed;
 * an empty optional string becomes null. Unknown fields are refused so typos surface.
 */
export function validateRecord(fields: FieldSpec[], body: unknown, mode: "create" | "update"): ValidationResult {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Send the record as a JSON object", fieldErrors: {} };
  }
  const input = body as Record<string, unknown>;
  const values: RecordValues = {};
  const fieldErrors: Record<string, string[]> = {};
  const fail = (name: string, message: string) => void (fieldErrors[name] = [message]);
  for (const key of Object.keys(input)) {
    if (!fields.some((field) => field.name === key)) fail(key, "Unknown field");
  }
  for (const field of fields) {
    let value = input[field.name];
    if (value === undefined) {
      if (mode === "update") continue;
      value = null;
    }
    if (typeof value === "string" && field.type === "string") value = value.trim();
    if (value === null || value === "") {
      if (field.optional) values[field.name] = null;
      else fail(field.name, "Required");
      continue;
    }
    switch (field.type) {
      case "string":
        if (typeof value !== "string") fail(field.name, "Must be text");
        else if (value.length > MAX_STRING_LENGTH) fail(field.name, `Use at most ${MAX_STRING_LENGTH} characters`);
        else values[field.name] = value;
        break;
      case "number":
        if (typeof value !== "number" || !Number.isFinite(value)) fail(field.name, "Must be a number");
        else values[field.name] = value;
        break;
      case "boolean":
        if (typeof value !== "boolean") fail(field.name, "Must be true or false");
        else values[field.name] = value;
        break;
      case "date":
        if (typeof value !== "string" || !isIsoDate(value)) fail(field.name, "Must be a date (yyyy-mm-dd)");
        else values[field.name] = value;
        break;
    }
  }
  if (Object.keys(fieldErrors).length) return { ok: false, message: "Check the highlighted fields", fieldErrors };
  return { ok: true, values };
}

/** `spentOn` → `Spent on`, for labels and column headers. */
export function fieldLabel(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** `tasks` → `task`, `categories` → `category`. Good enough for buttons and headings. */
export function singular(name: string): string {
  if (name.endsWith("ies")) return name.slice(0, -3) + "y";
  if (/(?:sses|xes|ches|shes)$/.test(name)) return name.slice(0, -2);
  if (name.endsWith("s") && !name.endsWith("ss")) return name.slice(0, -1);
  return name;
}

/** Valid example values for every field: for tests and seed data. */
export function sampleValues(fields: FieldSpec[], variant = 0): RecordValues {
  const values: RecordValues = {};
  for (const field of fields) {
    values[field.name] =
      field.type === "string"
        ? `Example ${field.name} ${variant + 1}`
        : field.type === "number"
          ? 42 + variant
          : field.type === "boolean"
            ? variant % 2 === 0
            : `2026-12-${String(3 + variant).padStart(2, "0")}`;
  }
  return values;
}
