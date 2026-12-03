---
inclusion: always
---

# CRITICAL BOUNDARIES - NEVER CROSS THESE

## T1: Toolkit Independence
❌ **NEVER** import a specific application's packages
❌ **NEVER** make modules depend on specific application implementations
✅ The toolkit is framework-agnostic and application-independent

## T2: Application Autonomy  
❌ **NEVER** hard-code tenancy, audit schemas, response envelopes, or design systems in modules
✅ Read app conventions from the profile
✅ Put customizable code in `scaffold` files the app owns

## T3: Headless by Default
❌ **NEVER** ship screens or styling as required files in modules
✅ Screens are optional `example` files that apps can customize

## T4: Immutability
❌ **NEVER** edit `releases/**` by hand
❌ **NEVER** change a module/package/starter/skill without bumping version
✅ Use `pnpm release` to create immutable artifacts

## T5: TypeScript Only (except Flutter templates)
❌ **NEVER** use Python or shell logic in the engine
✅ Use TypeScript for all toolkit code
✅ Dart is only allowed inside Flutter template files

## T6: Infrastructure Boundary
❌ **NEVER** add deploy, SSH, provisioning, or server agent code
❌ **NEVER** put credentials in this repository
✅ Infrastructure execution belongs to separate deployment tooling

## T7: Blueprints Compose, Never Contain
❌ **NEVER** put business logic in blueprints
❌ **NEVER** pin version ranges or unreleased versions in blueprints
✅ Blueprints only compose released assets

## T8: Generation ≠ Activation
❌ **NEVER** call GitHub API, set secrets, or enable deploys from toolkit
❌ **NEVER** create deploy jobs without approval-gated environments

## T9: Secrets Have No Values
❌ **NEVER** put default or dev values for secrets in manifests or examples

## T10: Never Infer Critical Choices
❌ **NEVER** guess `tenancy.mode` from keywords
❌ **NEVER** auto-select CI or infrastructure presets
❌ **NEVER** pick a module when multiple implement the same capability

## T11: Illustrative Assets Stay Out
❌ **NEVER** release content from `docs/examples/*`
❌ **NEVER** release assets with status `illustrative` or `planned`

#[[file:AGENTS.md]]
