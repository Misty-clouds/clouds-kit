# Requirements Document

## Introduction

The `records` capability gives any CloudsKit app per-user CRUD for one named resource. The fields
come from the command line (`--set name=tasks --set fields="title:string,done:boolean,due:date?"`).
The NestJS module (`records-nestjs`) serves the `records.http/v1` contract, and the Next.js module
(`records-next`) consumes it. Flutter has no client yet, so the mobile app in a `fullstack` or
`auth-app` project can sign in but cannot show the user's tasks or expenses.

This feature adds `records-flutter`: a headless Dart client for `records.http/v1`, plus an
optional, app-owned example screen. The same pattern as `auth-flutter` and `documents-flutter`.
It completes the demo, where TaskFlow and Spendly run on web **and** mobile from one foundation.

Read first: `AGENTS.md` (binding rules T1–T11), `CONTRIBUTING.md` (what to version),
`capabilities/records/contract/` (the wire contract and its fixtures, which are the source of
truth), `capabilities/auth/modules/auth-flutter/` (the module pattern to copy) and
`capabilities/records/modules/records-next/` (how the field spec is rendered and parsed).

## Requirements

### Requirement 1: Field spec in Dart

**User Story:** As a developer who installed `records` with a field spec, I want the Flutter app
to know the same fields, so that the mobile client validates and displays exactly what the API
accepts.

#### Acceptance Criteria

1. WHEN `records-flutter` is installed with `--set name=<name> --set fields=<spec>` THEN the
   generated code SHALL contain the spec string verbatim and parse it at runtime with the same
   grammar as `records-nestjs` (`name:type`, types `string|number|boolean|date`, `?` suffix for
   optional, comma separated).
2. IF the spec string is malformed THEN `kit add` SHALL refuse it before writing any file, through
   the option `pattern` in `module.json`.
3. WHEN the parser meets a `date` field THEN it SHALL read and write ISO `yyyy-mm-dd` strings and
   expose `DateTime` values to Dart code.

### Requirement 2: Repository over the contract

**User Story:** As a mobile developer, I want a typed repository for list, create, read, update
and delete, so that I can call the API without hand-writing HTTP code.

#### Acceptance Criteria

1. WHEN the app calls `list`, `create`, `get`, `update` or `remove` THEN the repository SHALL send
   the method and path that `records.http/v1` defines, with the bearer token from the auth
   session.
2. WHEN the API answers with an error status (400, 401, 404) THEN the repository SHALL throw a
   typed `RecordsException` that carries the contract's error body
   (`statusCode`, `message`, `fieldErrors` for 400).
3. The repository SHALL depend on a transport interface (no `dart:io`, no `http` package) so the
   app chooses its own HTTP client, as `AuthTransport` does.
4. WHEN the contract fixtures in `capabilities/records/contract/fixtures/` are decoded by the
   generated models THEN every fixture SHALL round-trip without loss (a generated contract test
   proves it).

### Requirement 3: State controller

**User Story:** As a mobile developer, I want a `ChangeNotifier` controller for the list, so that
widgets rebuild on load, create, update and delete without extra state packages.

#### Acceptance Criteria

1. WHEN `load()` is called THEN the controller SHALL expose `loading`, then either the items or
   an error.
2. WHEN `create`, `update` or `remove` succeeds THEN the controller SHALL update its items
   without a full reload, and SHALL restore the previous items if the request fails.
3. The controller SHALL be covered by a generated unit test that uses a fake transport.

### Requirement 4: Optional example screen

**User Story:** As someone recording a demo, I want a ready-made list-and-form screen, so that
TaskFlow and Spendly show their data on mobile right after `kit add`.

#### Acceptance Criteria

1. WHEN `--set screen=example` is passed THEN the module SHALL add an app-owned (`scaffold`)
   screen that lists the items and creates, edits and deletes them with a form generated from the
   field spec (text field, number field, switch, date picker).
2. WHEN `screen` is not passed THEN no widget files SHALL be written (headless by default, T3).
3. The example screen SHALL use only the app's `Theme` (Material 3) and SHALL hard-code no colors,
   brand or copy beyond the resource name.

### Requirement 5: Release and proof

**User Story:** As the maintainer, I want the module released and proven like every other module,
so that the catalog stays trustworthy.

#### Acceptance Criteria

1. WHEN the module is complete THEN `pnpm release && pnpm release:check` SHALL pass with
   `records-flutter@0.1.0` in the catalog and the `records` capability listing it.
2. WHEN installed into the mobile app of a fresh `clouds-kit create auth-app` project THEN
   `clouds-kit doctor --verify` SHALL pass (`flutter analyze` and `flutter test`).
3. The result SHALL be recorded in `docs/VERIFICATION.md`.
