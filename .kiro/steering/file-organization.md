---
inclusion: fileMatch
fileMatchPattern: '**/capabilities/**/*'
---

# Capability File Organization

When working with capabilities, follow this structure:

## Capability Root Structure

```
capabilities/<id>/
├── capability.json              # cloudstech.capability/v1 format
├── contract/
│   ├── README.md               # Contract documentation
│   └── fixtures/               # Canonical request/response examples
│       ├── *.json             # Test against these in every language
├── packages/                   # Framework-free runtime packages
│   └── <id>-core/
│       ├── package.json
│       ├── src/
│       │   ├── client.ts      # API client interface
│       │   ├── contracts.ts   # Zod schemas
│       │   └── ...            # Domain logic, ports
└── modules/                    # Framework-specific implementations
    └── <id>-<framework>/
        ├── module.json
        └── files/
```

## Module File Structure

Each module in `modules/<id>-<framework>/`:

### module.json
```json
{
  "id": "capability-framework",
  "version": "1.0.0",
  "capability": "capability",
  "frameworks": ["framework"],
  "files": {
    "path/to/file.ts": {
      "ownership": "generated",  // or "scaffold"
      "purpose": "..."
    }
  },
  "verify": ["typecheck", "test"],
  "provenance": "...",
  "assertions": "..."
}
```

### Ownership Rules

**generated**: Toolkit-owned, replaced on upgrades
- Controllers, providers, tokens
- Base repository interfaces
- Module wiring

**scaffold**: App-owned, never replaced
- Scope implementations (tenant/user filtering)
- Auth guards
- Persistence adapters
- API transport configuration
- Audit hooks

**example**: Optional, app-owned
- UI screens and components
- Unbranded implementations
- Customizable by teams

## Wire Contract Changes

When changing a contract:
1. Update `contract/fixtures/*.json` (canonical examples)
2. Update Zod schemas in package
3. Update Dart models (if Flutter modules exist)
4. Bump contract major if breaking
5. Update package version
6. Update every module version (major if contract is major)
7. All in the same commit

## Package Dependencies

Runtime packages in `packages/<id>-core/`:
- Must be framework-free
- Export domain logic, contracts, and ports
- Never assume application implementation
- Modules pin exact package versions

Example:
```json
// In module's generated files or module.json dependencies
"@cloudstech/documents-core": "1.2.3"  // Exact version
```

## Migrations

For database schema changes:
- Never edit released migration templates
- Add new migration with new ID
- Declare upgrade paths in `upgrades: [{from, notes}]`

Example in module.json:
```json
{
  "upgrades": [
    {
      "from": "1.0.0",
      "notes": "Added document subject index"
    }
  ]
}
```

## Testing

Every module must:
1. Test against contract fixtures
2. Pass in fresh starter app
3. Pass in existing app (pilot-existing-chq.sh)
4. Declare verification profile in module.json

#[[file:CONTRIBUTING.md]]
