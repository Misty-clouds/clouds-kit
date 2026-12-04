// Created by the CloudsKit toolkit (documents-nestjs 0.2.0).
// Project-owned: upgrades never modify this file.
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { DocumentScope } from "@cloudskit/documents-core";
import type { DocumentScopeResolver } from "./documents.tokens";

/**
 * The ONE place a DocumentScope is built from a request. Profile tenancy:
 * single. TaskFlow scopes files like tasks (records.scope.ts): each user sees
 * only their own attachments, so the owner key is the user id.
 */
@Injectable()
export class RequestDocumentScope implements DocumentScopeResolver {
  resolve(request: unknown): DocumentScope {
    const user = (request as { user?: { id?: unknown } }).user;
    if (!user || typeof user.id !== "string") throw new UnauthorizedException();
    return { ownerKey: user.id, actorId: user.id };
  }
}
