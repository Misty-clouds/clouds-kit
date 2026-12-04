// Created by CloudsKit (records-nestjs 0.1.0).
// Project-owned: upgrades never modify this file. This is where expenses meet this app's
// storage and auth.
import type { Provider } from "@nestjs/common";
import { Pool } from "pg";
import { FIELDS, RESOURCE } from "./records.fields";
import { PostgresRecordStore } from "./records.postgres";
import { UnavailableRecordStore } from "./records.stores";
import { RequestRecordScope } from "./records.scope";
import { RECORD_SCOPE, RECORD_STORE } from "./records.tokens";

export const recordsProviders: Provider[] = [
  {
    provide: RECORD_STORE,
    // Postgres: the "expenses" table is generated from the field spec and migrated on boot.
    useFactory: () => {
      const url = process.env.DATABASE_URL;
      if (!url) {
        const problem = "DATABASE_URL must be set to a Postgres connection string for the expenses store";
        // Production refuses to start; development and tests boot, and the routes answer 503.
        if (process.env.NODE_ENV === "production") throw new Error(problem);
        console.warn(`[expenses] ${problem}; its routes answer 503 until it is.`);
        return new UnavailableRecordStore(problem);
      }
      return new PostgresRecordStore(new Pool({ connectionString: url }), RESOURCE, FIELDS);
    },
  },
  { provide: RECORD_SCOPE, useClass: RequestRecordScope },
];
