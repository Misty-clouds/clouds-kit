// Created by CloudsKit (records-nestjs {{module.version}}).
// Project-owned: upgrades never modify this file.
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { RecordScopeResolver } from "./records.tokens";

/**
 * The ONE place a request becomes the owner key that scopes every {{options.name}} query. It reads
 * `request.user`, which auth-nestjs sets for signed-in requests; adapt it if this app's auth puts
 * the caller elsewhere. Profile tenancy: {{profile.tenancy.mode}}.
 */
@Injectable()
export class RequestRecordScope implements RecordScopeResolver {
  ownerOf(request: unknown): string {
    const user = (request as { user?: { id?: unknown; organizationId?: unknown } }).user;
    if (!user || typeof user.id !== "string") throw new UnauthorizedException();
{{#if profile.tenancy.mode=organization}}
    // Organization apps share records within the organization.
    if (typeof user.organizationId !== "string") throw new UnauthorizedException();
    return user.organizationId;
{{else}}
    // Each user sees only their own records.
    return user.id;
{{/if}}
  }
}
