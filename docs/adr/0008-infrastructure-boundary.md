# ADR-0008 — Infrastructure boundary: the toolkit generates, `clouds` executes

Status: Accepted · 2026-11-19 · supersedes the wording of AGENTS.md T6 ("Infrastructure belongs to CHQ")

## Context
T6 kept all infrastructure out of the toolkit. The new direction asks blueprints to compose
deployment configuration from the Clouds infrastructure tooling. That tooling is CHQ's:

- the `clouds` CLI (`tools/clouds-cli`), which validates `clouds.yaml`, runs Compose on the external
  `chq-apps` network, refuses published ports, waits for healthchecks, writes Caddy routes and
  reports to CHQ
- `chq-agent`
- the bootstrap installer

## Decision
- **Clouds Kit may generate deployment configuration from a versioned infrastructure preset.** That
  covers `clouds.yaml`, Compose files, Dockerfiles, and server env examples. It must never provision,
  deploy, SSH, hold credentials, or ship server-agent code.
- A preset targets the infrastructure tooling's **existing input contract** and must not require
  changes to `clouds deploy|status|logs|stop`. A preset that needs more lists it under
  `executor.missingFeatures`, and that becomes work in the infrastructure tooling. One example is a
  pre-deploy migration job.
- Selection is explicit (`--infra`), with no default. New deployment arrangements are new presets.
- A client app keeps its own runtime configuration (a server env file outside the repo), its
  credentials, its Compose project, and its data volumes.

## Consequences
- AGENTS.md T6 now reads: "Infrastructure *execution* belongs to the Clouds infrastructure tooling."
- Generated configuration is checked locally against the same rules `clouds` enforces (network, no
  ports, healthcheck), so a project fails in CI rather than on the server.
- `clouds deploy` reports to CHQ today. Deploying a generated project with `clouds` therefore requires
  CHQ. Plain `docker compose` does not.

## Revisit when
The infrastructure tooling gains a second executor (e.g. managed platforms). That means new preset
`executor.tool` values, without changing this boundary.
