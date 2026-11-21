# {{project.name}}

Created with Clouds Kit from the `{{blueprint.id}}` blueprint ({{blueprint.version}}). This README is
yours: rewrite it as the project grows.

| App | Path | Framework | Local URL |
| --- | --- | --- | --- |
| api | `{{apps.api.path}}` | {{apps.api.framework}} | {{apps.api.devUrl}} |
{{#if apps.web.present=true}}
| web | `{{apps.web.path}}` | {{apps.web.framework}} | {{apps.web.devUrl}} |
{{/if}}
{{#if apps.mobile.present=true}}
| mobile | `{{apps.mobile.path}}` | {{apps.mobile.framework}} | device or emulator |
{{/if}}

## Run it

```bash
clouds-kit doctor --verify      # every app's checks, plus contract compatibility
clouds-kit dev                  # each app's own dev command, with the API address wired in
```

`clouds-kit dev` sets `PORT` for each server and the API base URL in each client, and allows the
web app's origin in the API's CORS setting. Each app also runs on its own; see its README.
{{#if apps.mobile.present=true}}

The mobile app needs a device: `cd {{apps.mobile.path}} && flutter create --platforms=ios,android .`
once, then `clouds-kit dev --only mobile` (an Android emulator reaches your machine at
`http://10.0.2.2:3000`, not `localhost`).
{{/if}}

## Configuration and secrets

Every variable an app needs is listed, with its description, in that app's `.env.example`. Copy it
to `.env` (never committed) and fill in the values. Secrets never get a default.

Documents are stored in a private S3-compatible bucket (`DOCUMENTS_S3_*` in
`{{apps.api.path}}/.env.example`). The API resolves who may see which documents in
`{{apps.api.path}}/src/documents/documents.scope.ts`. Until it is connected to your
authentication, requests are rejected with 401.

## What the toolkit owns

- `.cloudstech/` records what was created: `project.json` (yours to edit) and `project.lock.json`
  (the toolkit's).
- `contracts/contracts.json` is generated from the app locks. It shows which app provides each API
  contract and which apps consume it.
- Files under `*/cloudstech/` and the module files listed in each app's `.cloudstech/kit.lock.json`
  are upgraded with `clouds-kit kit upgrade`. Everything else, including the example screens, is
  yours.

Add a capability to an app with `clouds-kit kit add <capability> --target <app>`.
