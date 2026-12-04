import type { INestApplication } from "@nestjs/common";
import type { AppConfig } from "./config";

/** Everything main.ts applies to the app, shared with the tests so they exercise the real setup. */
export function setupApp(app: INestApplication, config: AppConfig): void {
  app.enableShutdownHooks();
  if (config.corsOrigins.length) {
    app.enableCors({ origin: config.corsOrigins, credentials: true });
  }
}
