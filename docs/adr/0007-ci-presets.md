# ADR-0007 — CI presets generate files; activation is human

Status: Proposed · 2026-11-19

## Context
Blueprints should optionally produce GitHub Actions workflows that match the real composition.
Workflows can hold credentials and deploy production. Good operational practice gates production
deploys and credential changes behind a human.

## Decision
- A CI preset is a versioned asset that declares:
  - supported stacks, jobs by kind (`check`, `build`, `release-prep`, `deploy`), triggers
  - least-privilege permissions (every `write` justified)
  - secret and variable names, deploy environments
  - generated files and human `activation` steps
- **Generation and activation are separate operations.** `ci add` and `create --ci` only write files
  and print the activation steps. The toolkit never calls the GitHub API, sets secrets, creates
  environments or enables branch protection.
- **Deploy jobs** are manual (`workflow_dispatch`) and must run in an environment that has required
  reviewers (schema-enforced). `release-prep` may push a commit-tagged image, but never changes a
  running environment.
- Jobs are generated only for apps that exist, per app, with path filters.
- Selection is explicit. A blueprint lists compatible presets but never chooses one.

## Consequences
- A generated repository passes CI on its first pull request. Deploys stay off until a human sets up
  the environment.
- Adding a provider other than GitHub Actions is a new `provider` value and a new preset, not a
  change to existing ones.

## Revisit when
An external tool offers an audited, approval-gated activation flow. That tool could then *perform*
activation through its own approval process, while the toolkit still only generates files.
