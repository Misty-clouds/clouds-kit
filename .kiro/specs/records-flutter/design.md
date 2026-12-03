# Design Document: records-flutter

## Overview

`records-flutter` is a framework module of the `records` capability for Flutter
(`framework.id = flutter`, range `>=3.3.0 <4.0.0`). It follows the shape of `auth-flutter`: plain
Dart, generated files under `{{profile.paths.flutterLib}}/cloudskit/records/`, generated tests
under `{{profile.paths.flutterTest}}/cloudskit/`, and no runtime dependencies beyond the Flutter
SDK.

## Module manifest (`capabilities/records/modules/records-flutter/module.json`)

- `schema`: `cloudskit.module/v1`, `capability`: `records`, `version`: `0.1.0`.
- `contracts`: `["records.http/v1"]`.
- `requires.profile`: `["flutter.package"]`.
- `options`: copy `name` and `fields` from `records-next` **with identical keys,
  defaults and patterns**, so one command line works for every framework. The API always mounts the resource at `/<name>` (there is no `route` option). Add
  `screen` (`none|example`, default `none`).
- `files`:

| Source | Target | Ownership |
| --- | --- | --- |
| `records_fields.dart` | `lib/cloudskit/records/records_fields.dart` | generated |
| `records_models.dart` | `lib/cloudskit/records/records_models.dart` | generated |
| `records_transport.dart` | `lib/cloudskit/records/records_transport.dart` | generated |
| `records_repository.dart` | `lib/cloudskit/records/records_repository.dart` | generated |
| `records_controller.dart` | `lib/cloudskit/records/records_controller.dart` | generated |
| `records_contract_test.dart` | `test/cloudskit/records_contract_test.dart` | generated |
| `records_controller_test.dart` | `test/cloudskit/records_controller_test.dart` | generated |
| `records_screen.dart` (only `when options.screen=example`) | `lib/{{options.name}}/{{options.name}}_screen.dart` | scaffold |

Module files may only be `generated` or `scaffold` (no `example`), so the screen is `scaffold`,
like the records-next page. Check how records-next declares its conditional `page=example` file
and use the same mechanism. The field model is shared: read `capabilities/records/shared/records.ts`
and port its grammar, reserved names (`id`, `ownerId`, `createdAt`, `updatedAt`) and validation exactly.

## Components

### `records_fields.dart`

```dart
enum FieldType { string, number, boolean, date }
class FieldSpec { final String name; final FieldType type; final bool optional; }
const String fieldSpec = '{{options.fields}}';
final List<FieldSpec> fields = parseFields(fieldSpec);
List<FieldSpec> parseFields(String spec) { /* same grammar as records-nestjs */ }
```

The template engine has no loops (`packages/kit/src/template.ts`), so the spec string is rendered
once and parsed at runtime, exactly as the TypeScript modules do.

### `records_models.dart`

`RecordItem { String id; Map<String, Object?> values; DateTime createdAt; DateTime updatedAt; }`
with `fromJson`/`toJson` driven by `fields`. Dates are `yyyy-mm-dd` on the wire and `DateTime` in
Dart. `RecordsException(int statusCode, String message, Map<String, String>? fieldErrors)`, matching
the contract error body `{ statusCode, message, fieldErrors? }` (400 carries `fieldErrors`; 401,
404 and 503 do not). Optional fields always come back, as `null` when empty.

### `records_transport.dart` and `records_repository.dart`

Reuse the transport shape of `auth_transport.dart`:
`Future<Object?> send(String method, String path, {Object? body, String? bearerToken})`. The
repository takes the transport, a token provider (`Future<String?> Function()`, wired from
`AuthController`) and `basePath = '/{{options.name}}'`.

### `records_controller.dart`

`RecordsController extends ChangeNotifier` with `items`, `loading`, `error`, `load()`,
`create(values)`, `update(id, values)` and `remove(id)`. Updates are optimistic: snapshot, apply,
await the call, and restore the snapshot on failure.

### `records_screen.dart` (example)

A `StatefulWidget` that owns a controller: `ListView` of items (the first string field is the
title, the rest are subtitles), a FAB that opens a bottom-sheet form built from `fields`
(`TextFormField`, numeric keyboard for `number`, `SwitchListTile` for `boolean`, `showDatePicker`
for `date`), swipe-to-delete and tap-to-edit. Theme only, no colors.

## Wiring in a generated app

The `auth-app` mobile example (`blueprints/auth-app/files/mobile/main.dart`) builds `AppShell`
with destinations. The module does not patch app-owned files. Its `nextSteps` tell the developer
to add a `ShellDestination` for the screen. The showcase spec does that by hand in TaskFlow and
Spendly.

## Testing

- Contract test: decode every fixture in `capabilities/records/contract/fixtures/` (embed them in
  the test the way `auth_contract_test.dart` does) and compare after `toJson`.
- Controller test: a fake transport that records calls and can fail on demand, covering load,
  optimistic create/update/delete and rollback.
- Proof: a fresh `auth-app` project, `kit add records --target mobile --set name=tasks
  --set fields=... --set screen=example`, then `doctor --verify`.

## Implementation notes (from task 1)

- Error body (contract README, `validation-error.json`): `{ statusCode, message, fieldErrors? }`
  where `fieldErrors` maps a field name to a **list** of messages (`{"title": ["Required"]}`), not
  to one string. `RecordsException.fieldErrors` is therefore `Map<String, List<String>>`, with a
  `fieldError(name)` helper for the first message, the same shape as `AuthApiException`.
- Options reused verbatim from `records-next` / `records-nestjs`: `name` (no default, pattern
  `[a-z][a-z0-9]{0,39}`) and `fields` (no default, the long pattern that also refuses the reserved
  names). `screen` is new (`none|example`, default `none`). The engine anchors patterns, and
  `records.test.ts` checks that every records module refuses what `parseFields` refuses.
- Conditional files use the file entry's `"when": "options.page=example"` in records-next, so the
  screen uses `"when": "options.screen=example"`.
- `shared/records.ts` is TypeScript and is inlined into the TS modules with `@kit-include`. Dart
  cannot include it, so `records_fields.dart` is a hand port of `parseFields`, `isIsoDate`,
  `validateRecord`, `fieldLabel`, `singular` and `sampleValues` (same messages, same order), and the
  generated contract test checks it against the same fixtures (`invalid-input.json` must give
  exactly `validation-error.json`).

## Deviations from the text above

- `capability.json` has no list of modules (its Zod schema is strict: `schema`, `id`, `summary`,
  `contract`, `status`). The catalog lists a capability's modules automatically at release, so
  "listing" records-flutter means the catalog entry for `records` gains it; `capability.json` only
  needs no change. The capability README is updated instead.
- The models take the field list as a parameter (default: the installed `fields`), because the
  contract fixtures use the spec in `spec.json` while the app may be installed with another spec.
- The transport throws `RecordsException`. An app that already has an `AuthTransport` (auth-app)
  wraps it in a few lines that map `AuthApiException` to `RecordsException`; the module cannot do it
  itself because it does not require auth-flutter.
