# Implementation Plan

- [x] 1. Read the contract and the sibling modules
  - Read `capabilities/records/contract/` (README and every fixture), `records-next/module.json`
    and the field-spec parser in `records-nestjs`
  - Write down the exact error body shape and the option keys and patterns to reuse
  - _Requirements: 1.1, 2.1, 2.2_

- [x] 2. Create the module manifest
  - Add `capabilities/records/modules/records-flutter/module.json` as in design.md
  - Add `records-flutter` to `capabilities/records/capability.json`
  - _Requirements: 1.2, 4.2, 5.1_

- [x] 3. Field spec parser
  - [x] 3.1 Write `records_fields.dart` with `parseFields` matching the TypeScript grammar
  - [x] 3.2 Cover valid specs, optional fields and malformed input in the contract test file
  - _Requirements: 1.1, 1.3_

- [x] 4. Models, transport and repository
  - [x] 4.1 Write `records_models.dart` (`RecordItem`, `RecordsException`) driven by `fields`
  - [x] 4.2 Write `records_transport.dart` (same shape as `auth_transport.dart`)
  - [x] 4.3 Write `records_repository.dart` for list, create, get, update and remove with a bearer
    token
  - [x] 4.4 Write `records_contract_test.dart`: every fixture round-trips
  - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 5. Controller
  - [x] 5.1 Write `records_controller.dart` with optimistic updates and rollback
  - [x] 5.2 Write `records_controller_test.dart` with a fake transport
  - _Requirements: 3.1, 3.2, 3.3_

- [ ] 6. Example screen
  - Write `records_screen.dart` (list, bottom-sheet form generated from fields, swipe to delete),
    written only with `--set screen=example`
  - _Requirements: 4.1, 4.2, 4.3_

- [ ] 7. Release and prove
  - [ ] 7.1 `pnpm typecheck && pnpm test && pnpm release && pnpm release:check`
  - [ ] 7.2 Create a fresh `auth-app` project, `kit add records --target mobile --set name=tasks
    --set fields="title:string,done:boolean,due:date?" --set screen=example`, add the screen to
    the shell, then `clouds-kit doctor --verify`
  - [ ] 7.3 Record the result in `docs/VERIFICATION.md`
  - _Requirements: 5.1, 5.2, 5.3_
