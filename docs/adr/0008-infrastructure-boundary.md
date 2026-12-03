# ADR-0008 — Infrastructure boundary: the toolkit generates, a separate deployment tool executes

Status: Accepted · 2026-11-19 · supersedes the original wording of AGENTS.md T6 ("Infrastructure stays out of the toolkit")

## Context
T6 kept all infrastructure out of the toolkit. The new direction asks blueprints to compose
deployment configuration for a separate deployment tool. The tool the draft preset targets
(`executor.tool: "deploy-cli"` in the illustrative example) consists of:

- a deploy CLI, which validates a project manifest (`deploy.yaml`), runs Compose on a shared external
  network, refuses published ports, waits for healthchecks, writes reverse-proxy routes and reports
  each deployment to the operator's control plane
- a server agent on each managed host
- a bootstrap installer

## Decision
- **CloudsKit may generate deployment configuration from a versioned infrastructure preset.** That
  covers the deploy manifest, Compose files, Dockerfiles, and server env examples. It must never
  provision, deploy, SSH, hold credentials, or ship server-agent code.
- A preset targets the deployment tool's **existing input contract** and must not require changes to
  its `deploy|status|logs|stop` commands. A preset that needs more lists it under
  `executor.missingFeatures`, and that becomes work in the deployment tool. One example is a
  pre-deploy migration job.
- Selection is explicit (`--infra`), with no default. New deployment arrangements are new presets.
- A client app keeps its own runtime configuration (a server env file outside the repo), its
  credentials, its Compose project, and its data volumes.

## Consequences
- AGENTS.md T6 now reads: "Infrastructure *execution* belongs to separate deployment tooling."
- Generated configuration is checked locally against the same rules the deployment tool enforces
  (network, no ports, healthcheck), so a project fails in CI rather than on the server.
- The targeted deploy CLI reports to its operator's control plane, so deploying with it requires that
  control plane. Plain `docker compose` does not.

## Revisit when
The deployment tooling gains a second executor (e.g. managed platforms). That means new preset
`executor.tool` values, without changing this boundary.
