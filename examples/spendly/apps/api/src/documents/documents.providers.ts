// Created by the CloudsKit toolkit (documents-nestjs 0.2.0).
// Project-owned: upgrades never modify this file. This is where the documents
// capability meets this app's persistence, storage, audit log and auth.
import type { Provider } from "@nestjs/common";
import { Pool } from "pg";
import type { DocumentPolicy, ObjectStorage } from "@cloudskit/documents-core";
import { MemoryDocumentRecords } from "@cloudskit/documents-core";
import { S3ObjectStorage, s3ConfigFromEnv } from "@cloudskit/documents-core/s3";
import { PostgresDocumentRecords } from "./documents.postgres";
import { RequestDocumentScope } from "./documents.scope";
import {
  DOCUMENTS_AUDIT,
  DOCUMENTS_POLICY,
  DOCUMENTS_RECORDS,
  DOCUMENTS_SCOPE,
  DOCUMENTS_STORAGE,
} from "./documents.tokens";

// Spendly: files are receipts attached to expenses.
const policy: Partial<DocumentPolicy> = {
  maxBytes: 25 * 1024 * 1024,
  subjectTypes: ["expense"],
};

/**
 * Browsers upload and download through signed URLs, so those must name an address the browser can
 * reach (DOCUMENTS_S3_PUBLIC_ENDPOINT, e.g. http://localhost:9000), while the API checks uploads over
 * the address it can reach (DOCUMENTS_S3_ENDPOINT, e.g. http://minio:9000 under Docker Compose).
 * Without a public endpoint both use DOCUMENTS_S3_ENDPOINT.
 */
function storageFromEnv(env: NodeJS.ProcessEnv): ObjectStorage | undefined {
  const config = s3ConfigFromEnv(env, "DOCUMENTS_S3_");
  if (!config) return undefined;
  const internal = new S3ObjectStorage(config);
  const publicEndpoint = env.DOCUMENTS_S3_PUBLIC_ENDPOINT?.trim();
  if (!publicEndpoint || publicEndpoint === config.endpoint) return internal;
  const signer = new S3ObjectStorage({ ...config, endpoint: publicEndpoint });
  return {
    presignPut: (input) => signer.presignPut(input),
    presignGet: (input) => signer.presignGet(input),
    head: (key) => internal.head(key),
  };
}

export const documentsProviders: Provider[] = [
  {
    provide: DOCUMENTS_RECORDS,
    // Durable in Postgres (the same DATABASE_URL as expenses); in memory only when no database is set.
    useFactory: () => {
      const url = process.env.DATABASE_URL;
      return url ? new PostgresDocumentRecords(new Pool({ connectionString: url })) : new MemoryDocumentRecords();
    },
  },
  {
    provide: DOCUMENTS_STORAGE,
    // Undefined when unconfigured: storage endpoints then answer 503 instead of guessing.
    useFactory: () => storageFromEnv(process.env),
  },
  // Apps with an audit log must supply a DocumentAudit here.
  { provide: DOCUMENTS_AUDIT, useValue: undefined },
  { provide: DOCUMENTS_POLICY, useValue: policy },
  { provide: DOCUMENTS_SCOPE, useClass: RequestDocumentScope },
];
