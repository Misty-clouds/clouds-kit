// Created by CloudsKit (records-nestjs 0.1.0).
// Project-owned: upgrades never modify this file.
import { Injectable, UnauthorizedException } from "@nestjs/common";
import type { RecordScopeResolver } from "./records.tokens";

/**
 * The ONE place a request becomes the owner key that scopes every expenses query. It reads
 * `request.user`, which auth-nestjs sets for signed-in requests; adapt it if this app's auth puts
 * the caller elsewhere. Profile tenancy: single.
 */
@Injectable()
export class RequestRecordScope implements RecordScopeResolver {
  ownerOf(request: unknown): string {
    const user = (request as { user?: { id?: unknown; organizationId?: unknown } }).user;
    if (!user || typeof user.id !== "string") throw new UnauthorizedException();
    // Each user sees only their own records.
    return user.id;
  }
}
