/**
 * Runtime configuration, read once at startup from the environment.
 * The default port came from `.cloudstech/profile.json` (`server.port`) when the app was created.
 */
export interface AppConfig {
  port: number;
  /** Browser origins allowed to call this API with credentials. Empty disables CORS. */
  corsOrigins: string[];
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const rawPort = env.PORT ?? "{{profile.server.port}}";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535, got "${rawPort}"`);
  }
  const corsOrigins = (env.{{profile.server.corsOriginsEnv}} ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of corsOrigins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`{{profile.server.corsOriginsEnv}} has an invalid origin: "${origin}"`);
    }
    if (parsed.origin !== origin) {
      throw new Error(`{{profile.server.corsOriginsEnv}} entries must be bare origins like https://app.example.com, got "${origin}"`);
    }
  }
  return { port, corsOrigins };
}
