---
inclusion: fileMatch
fileMatchPattern: '**/blueprints/**/*'
---

# Blueprint Structure and Rules

## Core Principle (T7)

**Blueprints compose; they never contain functionality.**

Blueprints are purely compositional:
- Pin released starters at exact versions
- Pin released modules at exact versions
- Provide root templates (README, gitignore)
- Include optional example files
- Never contain business logic

## Blueprint File Structure

```
blueprints/<id>/
├── blueprint.json              # cloudstech.blueprint/v1 format
└── files/
    ├── README.md              # Root project template
    ├── gitignore              # Root gitignore template
    └── <app-role>/            # Optional example files per role
        └── *.tsx|*.dart       # Unbranded, app-owned screens
```

## blueprint.json Format (v1 - Works)

```json
{
  "schema": "cloudstech.blueprint/v1",
  "id": "blueprint-name",
  "version": "1.0.0",
  "name": "Human Readable Name",
  "description": "...",
  "apps": {
    "backend": {
      "frameworks": ["nestjs", "express"],
      "starter": { "id": "nestjs-api", "version": "1.2.3" },
      "capabilities": [
        {
          "id": "documents",
          "modules": {
            "nestjs": { "id": "documents-nestjs", "version": "2.3.4" }
          }
        }
      ],
      "profile": { /* overrides */ },
      "devPort": 4000
    }
  },
  "connections": [
    {
      "from": "web",
      "to": "backend", 
      "contract": "documents/v1",
      "auth": "jwt"
    }
  ]
}
```

## Critical Rules

### Version Pinning
✅ **MUST** pin exact versions: `"version": "1.2.3"`
❌ **NEVER** use ranges: `"version": "^1.2.3"` or `"version": "1.x"`
❌ **NEVER** pin unreleased versions

### Status Requirements
✅ Every pinned asset must be released
✅ Every choice must have status `pilot` or `stable`
❌ Never release with status `illustrative` or `planned`

The `release` command checks both requirements.

### Functionality
❌ **NEVER** put booking, auth, or domain logic in blueprints
✅ That logic belongs in capability modules
✅ Blueprints only select which modules to install

### Example Files

Optional files in `files/<app-role>/`:
- Marked as `example` ownership
- Unbranded screens/components
- Must pass app verification (e.g., `flutter analyze --fatal-infos`)
- Teams can customize or delete
- Use template variables: `{{app.name}}`, `{{app.dartName}}`, `{{profile.<path>}}`

### Templates

Root templates in `files/`:
- `README.md` - Project documentation
- `gitignore` - Root gitignore (stored without dot, listed in `renames`)

Template variables available:
- `{{project.name}}`
- `{{blueprint.id}}`, `{{blueprint.version}}`
- `{{apps.<name>.present}}` - boolean
- `{{apps.<name>.path}}` - relative path
- `{{apps.<name>.framework}}`
- `{{apps.<name>.devUrl}}`
- In example files: `{{app.*}}` and app's `{{profile.*}}`

### Connections

Wire apps together:
```json
{
  "from": "web",           // Client app
  "to": "backend",         // Server app
  "contract": "documents/v1",
  "auth": "jwt"
}
```

This wires:
- Backend dev URL → web's API base URL
- Web dev URL → backend's CORS origins
- Contract compatibility checks in `contracts/contracts.json`

## Verification

Blueprints must be proven with `scripts/pilot-blueprint.sh`:
- Every role flag combination
- `--yes`, `--dry-run`, `--json`, `--dev`
- `--with`/`--without` for capabilities
- Rollback and crash recovery
- Release refusal for unreleased pins
- dev command wiring

Add test cases in `blueprint.test.ts` and `pilot-blueprint.sh`.

## Versioning

Bump blueprint version when:
- Changing file templates
- Updating pinned versions
- Adding/removing capabilities
- Changing profile overrides
- Modifying connections

A new module or starter reaches projects through a new blueprint version.

## Multi-App Coordination

Blueprints create multi-app projects:
- Each app gets its own profile and lock
- Root `project.json` lists all apps
- One transaction journal at root
- Contract compatibility validated
- `clouds-kit dev` wires everything

#[[file:docs/ARCHITECTURE.md]]
#[[file:docs/MANIFESTS.md]]
