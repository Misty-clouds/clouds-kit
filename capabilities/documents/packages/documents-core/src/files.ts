import type { DocumentKind } from "./contracts.js";

/** A storage-safe ASCII file name. The display name is kept separately. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(-120);
  return cleaned || "document";
}

/** RFC 6266 attachment disposition with an ASCII fallback and a UTF-8 name. */
export function attachmentDisposition(name: string): string {
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase()
  );
  return `attachment; filename="${safeFileName(name)}"; filename*=UTF-8''${encoded}`;
}

export interface KindRule {
  kind: Exclude<DocumentKind, "other">;
  exact?: readonly string[];
  prefix?: string;
}

/**
 * Ordered MIME → kind rules; the first match wins and anything unmatched is
 * "other". Persistence adapters translate the same list into SQL so filtering
 * and display can never disagree.
 */
export const documentKindRules: readonly KindRule[] = [
  { kind: "pdf", exact: ["application/pdf"] },
  {
    kind: "spreadsheet",
    exact: [
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.oasis.opendocument.spreadsheet",
      "text/csv",
      "text/tab-separated-values",
    ],
  },
  {
    kind: "document",
    exact: [
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.oasis.opendocument.text",
      "application/rtf",
    ],
  },
  {
    kind: "presentation",
    exact: [
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.oasis.opendocument.presentation",
    ],
  },
  {
    kind: "archive",
    exact: ["application/zip", "application/x-7z-compressed", "application/x-tar", "application/gzip", "application/x-rar-compressed"],
  },
  { kind: "image", prefix: "image/" },
  { kind: "video", prefix: "video/" },
  { kind: "audio", prefix: "audio/" },
  { kind: "text", prefix: "text/", exact: ["application/json"] },
];

export function documentKind(mimeType: string): DocumentKind {
  const type = mimeType.toLowerCase();
  for (const rule of documentKindRules) {
    if (rule.exact?.includes(type) || (rule.prefix && type.startsWith(rule.prefix))) return rule.kind;
  }
  return "other";
}

/** Bytes → a compact human size, e.g. "7.4 MB". View formatting only. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}
