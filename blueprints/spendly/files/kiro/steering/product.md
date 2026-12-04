---
inclusion: always
---

# Product

{{project.name}} is a full-stack application created with CloudsKit from the `{{blueprint.id}}`
blueprint ({{blueprint.version}}). Replace this paragraph with what the product does, who it is for and
the problems it solves: the agent reads this file in every session.

## What already works

- Email and password accounts: sign-up, sign-in, the current user and sign-out (contract
  `auth.http/v1`).
- An HTTP API (`{{apps.api.path}}`) that every client talks to.
{{#if apps.web.present=true}}
- A signed-in web app (`{{apps.web.path}}`): a sign-in page, then an app frame with navigation and an
  account menu. Every route except `/sign-in` requires a session.
{{/if}}
{{#if apps.mobile.present=true}}
- A mobile app (`{{apps.mobile.path}}`) with a sign-in screen and an account tab, using bearer tokens.
{{/if}}
- Postgres 16 in `docker-compose.yml`, exposed to the API as `DATABASE_URL`, ready for capabilities
  that store data.

## Product rules for the agent

- New features are scoped to the signed-in user unless the product says otherwise.
- The screens are unbranded starting points. Restyle them with this product's design; keep the
  behavior (session checks, error states) intact.
- Prefer adding a released CloudsKit capability (`clouds-kit kit list`) over hand-writing an
  equivalent feature.
