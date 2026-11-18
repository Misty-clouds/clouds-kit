// Created by the Cloudstech toolkit (documents-nestjs {{module.version}}).
// Project-owned: upgrades never modify this file.
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { DocumentScope } from "@cloudstech/documents-core";
import type { DocumentScopeResolver } from "./documents.tokens";

/**
 * The ONE place a DocumentScope is built from a request. Profile tenancy:
 * {{profile.tenancy.mode}}. Adapt the request shape to this app's auth guard.
 */
@Injectable()
export class RequestDocumentScope implements DocumentScopeResolver {
  resolve(request: unknown): DocumentScope {
    const user = (request as { user?: { id?: unknown; organizationId?: unknown } }).user;
    if (!user || typeof user.id !== "string") throw new UnauthorizedException();
{{#if profile.tenancy.mode=organization}}
    if (typeof user.organizationId !== "string") throw new UnauthorizedException();
    return { ownerKey: user.organizationId, actorId: user.id };
{{else}}
    return { ownerKey: "{{profile.tenancy.ownerKey}}", actorId: user.id };
{{/if}}
  }
}
