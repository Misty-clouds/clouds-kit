# documents.http/v1 contract fixtures

These JSON payloads are the behavior contract shared by every documents client.

- TypeScript: `documents-core/src/contract.test.ts` parses each fixture with the Zod schema.
- Dart: the Flutter integration ships a generated test that round-trips the same payloads
  (embedded at release time) through its models and asserts equality.

A fixture change is a contract change. Update both clients in the same release.
