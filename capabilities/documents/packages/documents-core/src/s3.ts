import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { attachmentDisposition } from "./files.js";
import type { ObjectStorage } from "./ports.js";

export interface S3StorageConfig {
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Cloudflare R2: `https://<account>.r2.cloudflarestorage.com`. Omit for AWS. */
  endpoint?: string;
  /** R2 uses "auto". */
  region?: string;
  forcePathStyle?: boolean;
}

/**
 * Reads S3/R2 settings from an environment map using a caller-chosen prefix,
 * so each app keeps its own names (for example CLOUDFLARE_R2_* or R2_*).
 * Returns undefined when any required value is missing — storage is then
 * "not configured" and the service answers 503 rather than guessing.
 */
export function s3ConfigFromEnv(
  env: Record<string, string | undefined>,
  prefix = "DOCUMENTS_S3_"
): S3StorageConfig | undefined {
  const read = (name: string) => env[prefix + name]?.trim() || undefined;
  const bucket = read("BUCKET");
  const accessKeyId = read("ACCESS_KEY_ID");
  const secretAccessKey = read("SECRET_ACCESS_KEY");
  if (!bucket || !accessKeyId || !secretAccessKey) return undefined;
  return {
    bucket,
    accessKeyId,
    secretAccessKey,
    endpoint: read("ENDPOINT"),
    region: read("REGION") ?? "auto",
    forcePathStyle: read("FORCE_PATH_STYLE") === "true",
  };
}

export class S3ObjectStorage implements ObjectStorage {
  private readonly client: S3Client;

  constructor(
    private readonly config: S3StorageConfig,
    clientConfig: Partial<S3ClientConfig> = {}
  ) {
    this.client = new S3Client({
      region: config.region ?? "auto",
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle,
      maxAttempts: 2,
      // Presigned PUTs carry no body; do not sign a checksum of an empty one.
      requestChecksumCalculation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      ...clientConfig,
    });
  }

  async presignPut(input: { key: string; contentType: string; sizeBytes: number; expiresInSeconds: number }) {
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: input.key,
        ContentType: input.contentType,
        ContentLength: input.sizeBytes,
        // Never overwrite an existing object through a ticket.
        IfNoneMatch: "*",
      }),
      {
        expiresIn: input.expiresInSeconds,
        signableHeaders: new Set(["content-type", "if-none-match"]),
      }
    );
    return { url, headers: { "Content-Type": input.contentType, "If-None-Match": "*" } };
  }

  async head(key: string) {
    try {
      const object = await this.client.send(new HeadObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return { sizeBytes: Number(object.ContentLength ?? -1), contentType: object.ContentType };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404) return undefined;
      throw error;
    }
  }

  presignGet(input: { key: string; fileName: string; expiresInSeconds: number }) {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: input.key,
        ResponseContentDisposition: attachmentDisposition(input.fileName),
      }),
      { expiresIn: input.expiresInSeconds }
    );
  }
}
