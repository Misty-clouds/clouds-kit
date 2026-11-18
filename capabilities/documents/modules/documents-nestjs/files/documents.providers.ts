// Created by the Cloudstech toolkit (documents-nestjs {{module.version}}).
// Project-owned: upgrades never modify this file. This is where the documents
// capability meets this app's persistence, storage, audit log and auth.
import type { Provider } from "@nestjs/common";
import type { DocumentPolicy } from "@cloudstech/documents-core";
import { S3ObjectStorage, s3ConfigFromEnv } from "@cloudstech/documents-core/s3";
{{#if profile.persistence.engine=kysely}}
import { KyselyDocumentRecords } from "@cloudstech/documents-core/kysely";
{{else}}
import { MemoryDocumentRecords } from "@cloudstech/documents-core";
{{/if}}
{{#if options.databaseService!=}}
import { {{options.databaseService}} } from "{{options.databaseImport}}";
{{/if}}
import { RequestDocumentScope } from "./documents.scope";
import {
  DOCUMENTS_AUDIT,
  DOCUMENTS_POLICY,
  DOCUMENTS_RECORDS,
  DOCUMENTS_SCOPE,
  DOCUMENTS_STORAGE,
} from "./documents.tokens";

const policy: Partial<DocumentPolicy> = {
  maxBytes: {{options.maxMegabytes}} * 1024 * 1024,
  // allowedMimeTypes: ["application/pdf", "image/png"],
  // subjectTypes: ["project", "client"],
};

export const documentsProviders: Provider[] = [
{{#if profile.persistence.engine!=kysely}}
  // Not durable: replace with a persistent DocumentRecords before production.
  { provide: DOCUMENTS_RECORDS, useValue: new MemoryDocumentRecords() },
{{/if}}
{{#if options.databaseService!=}}
  {
    provide: DOCUMENTS_RECORDS,
    inject: [{{options.databaseService}}],
    useFactory: (database: {{options.databaseService}}) =>
      new KyselyDocumentRecords(database.{{options.databaseProperty}}, { table: "{{options.schema}}.{{options.table}}" }),
  },
{{/if}}
  {
    provide: DOCUMENTS_STORAGE,
    // Undefined when unconfigured: storage endpoints then answer 503 instead of guessing.
    useFactory: () => {
      const config = s3ConfigFromEnv(process.env, "{{options.envPrefix}}");
      return config ? new S3ObjectStorage(config) : undefined;
    },
  },
  // Apps with an audit log must supply a DocumentAudit here.
  { provide: DOCUMENTS_AUDIT, useValue: undefined },
  { provide: DOCUMENTS_POLICY, useValue: policy },
  { provide: DOCUMENTS_SCOPE, useClass: RequestDocumentScope },
];
