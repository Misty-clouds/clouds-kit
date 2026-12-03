import { z } from "zod";
import { appRole, appRoles, assetRef, frameworkIds } from "./schema";

export { appRole, appRoles, assetRef };

/**
 * DRAFT manifests for assets that do not exist yet: application blueprints,
 * CI presets, infrastructure presets, and the project-level manifest and lock
 * that record a multi-application composition.
 *
 * Status: proposed (`v1alpha1`). No command reads these schemas, `release`
 * does not collect these asset kinds, and nothing here appears in
 * `catalog/catalog.json`. They exist so the proposals in
 * `docs/MANIFESTS.md` are precise and the examples in `docs/examples/` are
 * checked by `schema-draft.test.ts`. Expect breaking changes until each kind
 * is implemented, at which point it moves into `schema.ts` as `v1`.
 *
 * Design notes live in docs/ARCHITECTURE.md and docs/adr/.
 */

const semverText = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "Use an exact semantic version");
const id = z.string().regex(/^[a-z][a-z0-9-]*$/, "Use a lower-case kebab-case id");
const relPath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !/^[a-zA-Z]:/.test(p) && !p.split("/").includes(".."), "Paths must be relative and stay inside the project");
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const envName = z.string().regex(/^[A-Z][A-Z0-9_]*$/, "Use an upper-case environment variable name");
/** Plan-time rule in the engine's existing condition syntax (`path=value` / `path!=value`). */
const assertion = z.object({ when: z.string().optional(), check: z.string(), message: z.string() }).strict();

/**
 * Lifecycle of an asset or of one choice inside it. `illustrative` assets are
 * documentation only; `planned` choices are designed but not built; only
 * `pilot`, `stable` and `deprecated` may ever be released.
 */
export const lifecycle = z.enum(["illustrative", "planned", "pilot", "stable", "deprecated"]);

export type AppRole = (typeof appRoles)[number];

const frameworkOrNone = z.union([z.enum(frameworkIds), z.literal("none")]);
const comment = z.string().optional();

// ─── Blueprint ────────────────────────────────────────────────────────────────

const blueprintChoice = z
  .object({
    framework: z.enum(frameworkIds),
    status: lifecycle,
    /** The framework starter this application is created from. */
    starter: assetRef,
    /** Profile values this choice sets on the generated app (merged over the starter's profile). */
    profile: z.record(z.string(), z.unknown()).default({}),
    /** Capability id → pinned framework integration (module) for this framework. */
    modules: z.record(id, assetRef).default({}),
    /** Optional app-owned presentation: starter screens the team customizes (ownership `example`). */
    examples: z
      .array(z.object({ id, summary: z.string(), default: z.boolean() }).strict())
      .default([]),
    /** Default local development port, when the app serves HTTP. */
    devPort: z.number().int().min(1024).max(65535).optional(),
  })
  .strict();

const blueprintApp = z
  .object({
    role: appRole,
    /** Where the app lives in the generated project. */
    path: relPath,
    /** A required app cannot be `none`. */
    required: z.boolean(),
    default: frameworkOrNone,
    choices: z.array(blueprintChoice).min(1),
  })
  .strict();

export const blueprintManifest = z
  .object({
    schema: z.literal("cloudskit.blueprint/v1alpha1"),
    $comment: comment,
    id,
    version: semverText,
    status: lifecycle,
    summary: z.string().min(1),
    /** App name (also the CLI flag value's key, e.g. `api`) → its role and framework choices. */
    apps: z.record(id, blueprintApp),
    capabilities: z
      .array(
        z
          .object({
            id,
            required: z.boolean(),
            /** Optional capabilities: selected unless the developer opts out. */
            default: z.boolean().optional(),
            /** Contract all participating apps must share, e.g. `booking/v1`. */
            contract: z.string().optional(),
            /** Roles that must receive an implementation of this capability. */
            roles: z.array(appRole).min(1),
            description: z.string(),
          })
          .strict()
      )
      .default([]),
    /** Cross-app rules over `apps.<name>=<framework|none>` and `capabilities.<id>=true|false`. */
    assertions: z.array(assertion).default([]),
    /** Client → backend relationships. Env names come from each client's profile, values from dev ports. */
    connections: z
      .array(
        z
          .object({
            from: id,
            to: id,
            contract: z.string(),
            auth: z.enum(["none", "bearer", "cookie", "app-defined"]),
          })
          .strict()
      )
      .default([]),
    /** Configuration the generated project documents in `.env.example` files. Secrets have no value. */
    environment: z
      .array(
        z
          .object({
            app: id,
            name: envName,
            required: z.boolean(),
            secret: z.boolean(),
            description: z.string(),
            /** Local development value; may reference `{{apps.<name>.devUrl}}`. Forbidden for secrets. */
            devValue: z.string().optional(),
          })
          .strict()
      )
      .default([]),
    /** Presets known to fit this blueprint. Selection is still explicit (ADR-0007, ADR-0008). */
    presets: z
      .object({ ci: z.array(assetRef).default([]), infra: z.array(assetRef).default([]) })
      .strict()
      .default({ ci: [], infra: [] }),
    /** Verification run after composition, in addition to every app's own profiles. */
    verify: z
      .array(
        z
          .object({
            kind: z.enum(["app-profiles", "contract-compatibility", "integration-smoke"]),
            description: z.string(),
          })
          .strict()
      )
      .min(1),
    nextSteps: z.array(z.string()).default([]),
  })
  .strict()
  .superRefine((bp, ctx) => {
    const appNames = new Set(Object.keys(bp.apps));
    const capIds = new Set(bp.capabilities.map((c) => c.id));
    // v1alpha1: one app per role, so `--backend/--web/--mobile` map to apps unambiguously (ADR-0004).
    const roles = Object.values(bp.apps).map((a) => a.role);
    if (new Set(roles).size !== roles.length) ctx.addIssue({ code: "custom", path: ["apps"], message: "at most one app per role" });
    for (const [name, app] of Object.entries(bp.apps)) {
      const frameworks = app.choices.map((c) => c.framework);
      if (new Set(frameworks).size !== frameworks.length) {
        ctx.addIssue({ code: "custom", path: ["apps", name, "choices"], message: "each framework may appear once per app" });
      }
      if (app.default === "none" && app.required) {
        ctx.addIssue({ code: "custom", path: ["apps", name, "default"], message: "a required app cannot default to none" });
      }
      if (app.default !== "none" && !frameworks.includes(app.default)) {
        ctx.addIssue({ code: "custom", path: ["apps", name, "default"], message: `default ${app.default} is not one of the choices` });
      }
      for (const [i, choice] of app.choices.entries()) {
        for (const capability of Object.keys(choice.modules)) {
          if (!capIds.has(capability)) {
            ctx.addIssue({ code: "custom", path: ["apps", name, "choices", i, "modules", capability], message: "capability is not declared by the blueprint" });
          }
        }
        // A required capability must be implementable by every choice of every role it targets.
        for (const cap of bp.capabilities.filter((c) => c.required && c.roles.includes(app.role))) {
          if (!choice.modules[cap.id]) {
            ctx.addIssue({ code: "custom", path: ["apps", name, "choices", i, "modules"], message: `required capability ${cap.id} has no ${choice.framework} module` });
          }
        }
      }
    }
    for (const [i, connection] of bp.connections.entries()) {
      for (const end of ["from", "to"] as const) {
        if (!appNames.has(connection[end])) {
          ctx.addIssue({ code: "custom", path: ["connections", i, end], message: `unknown app ${connection[end]}` });
        }
      }
      if (bp.apps[connection.to] && bp.apps[connection.to]!.role !== "backend") {
        ctx.addIssue({ code: "custom", path: ["connections", i, "to"], message: "connections point at a backend app" });
      }
    }
    for (const [i, variable] of bp.environment.entries()) {
      if (!appNames.has(variable.app)) ctx.addIssue({ code: "custom", path: ["environment", i, "app"], message: `unknown app ${variable.app}` });
      if (variable.secret && variable.devValue !== undefined) {
        ctx.addIssue({ code: "custom", path: ["environment", i, "devValue"], message: "secrets never carry a value" });
      }
    }
  });
export type BlueprintManifest = z.infer<typeof blueprintManifest>;

// ─── CI preset ────────────────────────────────────────────────────────────────

const workflowPath = relPath.refine((p) => p.startsWith(".github/workflows/") && /\.ya?ml$/.test(p), "CI files live in .github/workflows/");

export const ciPresetManifest = z
  .object({
    schema: z.literal("cloudskit.ci-preset/v1alpha1"),
    $comment: comment,
    id,
    version: semverText,
    status: lifecycle,
    summary: z.string().min(1),
    provider: z.literal("github-actions"),
    /** Stacks this preset can check; jobs are generated only for apps that are present. */
    supports: z.array(z.object({ role: appRole, framework: z.enum(frameworkIds) }).strict()).min(1),
    jobs: z
      .array(
        z
          .object({
            id,
            /** Generated once per app whose framework is listed; omitted for project-wide jobs. */
            frameworks: z.array(z.enum(frameworkIds)).default([]),
            summary: z.string(),
            steps: z.array(z.string()).min(1),
            /** release-prep builds and stores artifacts; only deploy changes a running environment. */
            kind: z.enum(["check", "build", "release-prep", "deploy"]),
            /** Generation condition over the project, e.g. `presets.infra!=none`. */
            when: z.string().optional(),
            /** Job-level token permissions that differ from the workflow default. */
            permissions: z.record(z.string(), z.enum(["read", "write", "none"])).default({}),
            /** Deploy jobs name an approval-gated environment. */
            environment: id.optional(),
          })
          .strict()
      )
      .min(1),
    triggers: z
      .object({
        pullRequest: z.boolean(),
        push: z.array(z.string()).default([]),
        workflowDispatch: z.boolean().default(false),
        /** Only touch paths that belong to the app the job checks. */
        pathFilters: z.boolean().default(true),
      })
      .strict(),
    /** Workflow-level token permissions: least privilege, normally `contents: read`. */
    permissions: z.record(z.string(), z.enum(["read", "write", "none"])),
    /** Why each write scope is needed, keyed `<scope>` or `<job>.<scope>`. Required for every write. */
    permissionNotes: z.record(z.string(), z.string()).default({}),
    secrets: z
      .array(z.object({ name: envName, required: z.boolean(), usedBy: z.array(id).min(1), description: z.string() }).strict())
      .default([]),
    variables: z.array(z.object({ name: envName, description: z.string() }).strict()).default([]),
    /** GitHub environments a deploy job runs in. Approval is configured by a human (ADR-0007). */
    environments: z
      .array(z.object({ name: id, requiredReviewers: z.literal(true), description: z.string() }).strict())
      .default([]),
    files: z
      .array(
        z
          .object({
            source: relPath,
            /** May use {{app.name}} for per-app workflows. */
            target: workflowPath,
            ownership: z.enum(["generated", "scaffold"]),
            perApp: z.boolean().default(false),
            when: z.string().optional(),
          })
          .strict()
      )
      .min(1),
    /** Human steps that activate external services. Generation never performs them. */
    activation: z.array(z.string()).default([]),
  })
  .strict()
  .superRefine((preset, ctx) => {
    for (const [scope, level] of Object.entries(preset.permissions)) {
      if (level === "write" && !preset.permissionNotes[scope]) {
        ctx.addIssue({ code: "custom", path: ["permissions", scope], message: "write permission needs a permissionNotes entry" });
      }
    }
    const environments = new Set(preset.environments.map((e) => e.name));
    for (const [i, job] of preset.jobs.entries()) {
      for (const [scope, level] of Object.entries(job.permissions)) {
        if (level === "write" && !preset.permissionNotes[`${job.id}.${scope}`]) {
          ctx.addIssue({ code: "custom", path: ["jobs", i, "permissions", scope], message: `write permission needs permissionNotes["${job.id}.${scope}"]` });
        }
      }
      if (job.kind === "deploy" && (!job.environment || !environments.has(job.environment))) {
        ctx.addIssue({ code: "custom", path: ["jobs", i, "environment"], message: "deploy jobs run in a declared, approval-gated environment" });
      }
      if (job.kind !== "deploy" && job.environment) {
        ctx.addIssue({ code: "custom", path: ["jobs", i, "environment"], message: "only deploy jobs use deployment environments" });
      }
    }
    const jobIds = new Set(preset.jobs.map((j) => j.id));
    for (const [i, secret] of preset.secrets.entries()) {
      for (const job of secret.usedBy) {
        if (!jobIds.has(job)) ctx.addIssue({ code: "custom", path: ["secrets", i, "usedBy"], message: `unknown job ${job}` });
      }
    }
  });
export type CiPresetManifest = z.infer<typeof ciPresetManifest>;

// ─── Infrastructure preset ────────────────────────────────────────────────────

export const infraPresetManifest = z
  .object({
    schema: z.literal("cloudskit.infra-preset/v1alpha1"),
    $comment: comment,
    id,
    version: semverText,
    status: lifecycle,
    summary: z.string().min(1),
    /**
     * The infrastructure tooling that executes what this preset generates, and
     * the input contract it must satisfy. The toolkit never provisions or deploys.
     */
    executor: z
      .object({
        tool: z.literal("deploy-cli"),
        contract: z.string(),
        commands: z.array(z.string()).min(1),
        /** Executor capabilities this preset relies on that do not exist yet. */
        missingFeatures: z.array(z.string()).default([]),
      })
      .strict(),
    /** A named deployment arrangement, e.g. one host behind a shared Caddy edge. */
    arrangement: id,
    supports: z
      .array(
        z
          .object({
            role: appRole,
            framework: z.enum(frameworkIds),
            /** container: built and run by the executor; store: built by a release pipeline, never deployed here. */
            runtime: z.enum(["container", "store", "unsupported"]),
          })
          .strict()
      )
      .min(1),
    files: z
      .array(
        z
          .object({
            source: relPath,
            target: relPath,
            ownership: z.enum(["generated", "scaffold"]),
            perApp: z.boolean().default(false),
            when: z.string().optional(),
          })
          .strict()
      )
      .min(1),
    environment: z
      .object({
        /** Where the executor reads runtime configuration on the server. Never committed. */
        serverEnvFile: z.string(),
        variables: z
          .array(z.object({ role: z.union([appRole, z.literal("*")]), name: envName, required: z.boolean(), secret: z.boolean(), description: z.string() }).strict())
          .default([]),
      })
      .strict(),
    health: z
      .array(z.object({ role: appRole, path: z.string().regex(/^\//), interval: z.string(), retries: z.number().int().min(1) }).strict())
      .default([]),
    migrations: z
      .object({
        strategy: z.enum(["predeploy-job", "app-start", "manual", "none"]),
        description: z.string(),
      })
      .strict(),
    storage: z
      .array(z.object({ name: id, role: appRole, mount: z.string().regex(/^\//), backup: z.boolean(), description: z.string() }).strict())
      .default([]),
    network: z
      .object({ external: z.string(), publishPorts: z.literal(false) })
      .strict(),
    verify: z.array(z.object({ step: z.string(), runsWhere: z.enum(["local", "ci", "server"]) }).strict()).min(1),
    /** Human-gated steps that provisioning and first deployment require. */
    activation: z.array(z.string()).default([]),
  })
  .strict();
export type InfraPresetManifest = z.infer<typeof infraPresetManifest>;

// ─── Project manifest and lock (multi-application composition) ────────────────

/**
 * The project manifest and lock moved to `schema.ts` as `v1` in M1 (ADR-0002).
 * They are re-exported here so draft code and tests keep one import site.
 */
export { projectLock, projectManifest, type ProjectLock, type ProjectManifest } from "./schema";

/** Ownership for files the toolkit writes, extended with app-owned examples (ADR-0005). */
export const draftOwnership = z.enum(["generated", "scaffold", "example", "starter", "migration"]);
