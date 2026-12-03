# ADR-0009 — Separate storage domains; durable orchestrator coding artifacts

Status: Accepted · 2026-11-19 · orchestrator implementation pending (ROADMAP C1)

## Context
Three kinds of stored output are easy to conflate:

1. files users upload into client applications (the documents capability)
2. toolkit release artifacts
3. patches and manifests an external agent orchestrator produces when it delegates coding work to
   CloudsKit

The orchestrator piloted with CloudsKit writes (3) to a delegation artifact directory that defaults
to `/tmp`, so the files don't survive a restart.

## Decision
- **Application uploads:** each application's own bucket and credentials. The toolkit only ships the
  code.
- **Toolkit release distribution:** git, meaning `releases/` and tags on the toolkit remote (D3). A
  binary store only if one is justified later.
- **Orchestrator coding artifacts:** written to a persistent local volume, then uploaded to a private
  bucket dedicated to them. The flow is:
  1. compute checksums
  2. upload
  3. verify by reading back size and checksum
  4. record local path, remote key, checksum and verification time on the delegation
  5. on failure, keep the local files and mark the delegation for retry

  Local files are deleted only after verified upload, under a retention policy.
- No bucket or credential is shared between domains. Any public bucket the orchestrator uses to
  distribute its own binaries is a fourth, separate thing.

## Consequences
- The orchestrator needs a migration for its delegation records, a storage client with write-only
  credentials, a retry path, and a mounted volume. That is work in the orchestrator, not here.
- CloudsKit itself stores nothing remotely, and works offline from a local or git catalog.
