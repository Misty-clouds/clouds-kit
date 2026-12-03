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
{{#if apps.web.present=true}}

Open {{apps.web.devUrl}}, create an account, and you land in the signed-in app.
{{/if}}
{{#if apps.mobile.present=true}}

The mobile app needs a device: `cd {{apps.mobile.path}} && flutter create --platforms=ios,android .`
once, then `clouds-kit dev --only mobile` (an Android emulator reaches your machine at
`http://10.0.2.2:3000`, not `localhost`).
{{/if}}

## Accounts and sessions

The API (`{{apps.api.path}}/src/auth/`) implements the `auth.http/v1` contract: sign-up, sign-in, the
current user and sign-out. Browsers get an httpOnly cookie and never see a token; the mobile app gets a
bearer token. Every request then carries `request.user`, which other capabilities use to scope their
data. Protect your own routes with `@UseGuards(RequireAuth)`.

In development, accounts are kept in `{{apps.api.path}}/.data/` (git-ignored) and a signing secret is
generated there. Before you deploy, set `AUTH_SECRET` and replace the development user store in
`{{apps.api.path}}/src/auth/auth.providers.ts` with your database.

## Add a feature

```bash
clouds-kit kit add documents --target api
clouds-kit kit add documents --target web --set page=example
```

Each command previews with `--dry-run`, installs in one transaction, and records what it wrote in the
app's `.cloudstech/kit.lock.json`.

## What the toolkit owns

- `.cloudstech/` records what was created: `project.json` (yours to edit) and `project.lock.json`
  (the toolkit's).
- `contracts/contracts.json` is generated from the app locks: which app provides each API contract and
  which apps consume it.
- Module files listed in each app's `.cloudstech/kit.lock.json` as `generated` are upgraded with
  `clouds-kit kit upgrade`. Everything else, including the example screens, is yours.
