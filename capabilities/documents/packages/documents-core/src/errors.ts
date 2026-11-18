/**
 * Framework-neutral failures. Integrations map them to their transport:
 * NotFound → 404, Validation → 400, StorageUnavailable → 503.
 */
export class DocumentError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "validation" | "storage_unavailable"
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class DocumentNotFoundError extends DocumentError {
  constructor(message = "Document not found") {
    super(message, "not_found");
  }
}

export class DocumentValidationError extends DocumentError {
  constructor(
    message: string,
    readonly fieldErrors: Record<string, string[]> = {}
  ) {
    super(message, "validation");
  }
}

export class StorageUnavailableError extends DocumentError {
  constructor(message = "Document storage is unavailable") {
    super(message, "storage_unavailable");
  }
}
