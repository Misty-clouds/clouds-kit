// Created by CloudsKit (auth-nestjs 0.1.0).
// Project-owned: upgrades never modify this file. This is where auth meets this app's
// user storage and configuration.
import type { Provider } from "@nestjs/common";
import { authConfigFromEnv } from "./auth.config";
import { FileUserStore } from "./auth.stores";
import { AUTH_CONFIG, AUTH_USERS } from "./auth.tokens";

export const authProviders: Provider[] = [
  {
    provide: AUTH_USERS,
    // Development store: a JSON file under .data/ (git-ignored). Replace it with a
    // database-backed UserStore (findByEmail, findById, create) before you deploy.
    useFactory: () => new FileUserStore(".data/users.json"),
  },
  {
    provide: AUTH_CONFIG,
    useFactory: () =>
      authConfigFromEnv(process.env, {
        secretEnv: "AUTH_SECRET",
        ttlSeconds: 168 * 60 * 60,
        cookieName: "taskflow_session",
        dataDir: ".data",
      }),
  },
];
