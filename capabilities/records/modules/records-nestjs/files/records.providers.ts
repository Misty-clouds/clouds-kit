// Created by CloudsKit (records-nestjs {{module.version}}).
// Project-owned: upgrades never modify this file. This is where {{options.name}} meet this app's
// storage and auth.
import type { Provider } from "@nestjs/common";
{{#if options.store=postgres}}
import { Pool } from "pg";
import { FIELDS, RESOURCE } from "./records.fields";
import { PostgresRecordStore } from "./records.postgres";
import { UnavailableRecordStore } from "./records.stores";
{{/if}}
{{#if options.store=file}}
import { FileRecordStore } from "./records.stores";
{{/if}}
{{#if options.store=memory}}
import { MemoryRecordStore } from "./records.stores";
{{/if}}
import { RequestRecordScope } from "./records.scope";
import { RECORD_SCOPE, RECORD_STORE } from "./records.tokens";

export const recordsProviders: Provider[] = [
  {
    provide: RECORD_STORE,
{{#if options.store=postgres}}
    // Postgres: the "{{options.name}}" table is generated from the field spec and migrated on boot.
    useFactory: () => {
      const url = process.env.{{options.databaseUrlEnv}};
      if (!url) {
        const problem = "{{options.databaseUrlEnv}} must be set to a Postgres connection string for the {{options.name}} store";
        // Production refuses to start; development and tests boot, and the routes answer 503.
        if (process.env.NODE_ENV === "production") throw new Error(problem);
        console.warn(`[{{options.name}}] ${problem}; its routes answer 503 until it is.`);
        return new UnavailableRecordStore(problem);
      }
      return new PostgresRecordStore(new Pool({ connectionString: url }), RESOURCE, FIELDS);
    },
{{/if}}
{{#if options.store=file}}
    // Development store: a JSON file under {{options.dataDir}}/ (git-ignored). Before you deploy, use a
    // database: `clouds-kit kit add records --set store=postgres` adds records.postgres.ts and pg,
    // then return a PostgresRecordStore here (this file is yours, so the toolkit leaves it alone).
    useFactory: () => new FileRecordStore("{{options.dataDir}}/{{options.name}}.json"),
{{/if}}
{{#if options.store=memory}}
    // Not durable: records are lost on restart.
    useFactory: () => new MemoryRecordStore(),
{{/if}}
  },
  { provide: RECORD_SCOPE, useClass: RequestRecordScope },
];
