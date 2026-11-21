/**
 * Public runtime configuration. `process.env.{{profile.web.apiBaseEnv}}` must be written literally so
 * Next.js can inline it into browser bundles at build time.
 */
export function apiBaseUrl(value: string | undefined = process.env.{{profile.web.apiBaseEnv}}): string {
  const base = (value ?? "").trim();
  if (!base) return "";
  let parsed: URL;
  try {
    parsed = new URL(base);
  } catch {
    throw new Error(`{{profile.web.apiBaseEnv}} must be an absolute URL, got "${base}"`);
  }
  return parsed.href.replace(/\/+$/, "");
}
