// Created by Clouds Kit (auth-nestjs {{module.version}}).
// Project-owned: upgrades never modify this file. This is where auth meets this app's
// user storage and configuration.
import type { Provider } from "@nestjs/common";
import { authConfigFromEnv } from "./auth.config";
{{#if options.store=memory}}
import { MemoryUserStore } from "./auth.stores";
{{else}}
import { FileUserStore } from "./auth.stores";
{{/if}}
import { AUTH_CONFIG, AUTH_USERS } from "./auth.tokens";

export const authProviders: Provider[] = [
  {
    provide: AUTH_USERS,
{{#if options.store=memory}}
    // Not durable: accounts are lost on restart. Replace with a database-backed UserStore.
    useFactory: () => new MemoryUserStore(),
{{else}}
    // Development store: a JSON file under {{options.dataDir}}/ (git-ignored). Replace it with a
    // database-backed UserStore (findByEmail, findById, create) before you deploy.
    useFactory: () => new FileUserStore("{{options.dataDir}}/users.json"),
{{/if}}
  },
  {
    provide: AUTH_CONFIG,
    useFactory: () =>
      authConfigFromEnv(process.env, {
        secretEnv: "{{options.envPrefix}}SECRET",
        ttlSeconds: {{options.ttlHours}} * 60 * 60,
        cookieName: "{{options.cookieName}}",
        dataDir: "{{options.dataDir}}",
      }),
  },
];
