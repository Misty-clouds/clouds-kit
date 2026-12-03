/**
 * Public runtime configuration. `process.env.NEXT_PUBLIC_API_URL` must be written literally so
 * Next.js can inline it into browser bundles at build time.
 */
export function apiBaseUrl(value: string | undefined = process.env.NEXT_PUBLIC_API_URL): string {
  const base = (value ?? "").trim();
  if (!base) return "";
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error(`NEXT_PUBLIC_API_URL must be an absolute URL, got "${base}"`);
  }
  return parsed.href.replace(/\/+$/, "");
}
