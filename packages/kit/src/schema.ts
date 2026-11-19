import { z } from "zod";

/**
 * Every file the toolkit reads or writes has a versioned schema id. A reader
 * rejects a schema it does not know rather than guessing.
 */

const semverText = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "Use an exact semantic version");
const id = z.string().regex(/^[a-z][a-z0-9-]*$/, "Use a lower-case kebab-case id");
const relPath = z
  .string()
  .min(1)
  .refine((p) => !p.startsWith("/") && !/^[a-zA-Z]:/.test(p), "Paths must be relative");

export const frameworkIds = ["nestjs", "express", "nextjs", "react", "flutter", "react-native"] as const;
export type FrameworkId = (typeof frameworkIds)[number];

export const verificationProfileIds = ["node-typescript", "flutter"] as const;
export type VerificationProfileId = (typeof verificationProfileIds)[number];

export const provenance = z.object({
  sources: z
    .array(
      z.object({
        repository: z.string(),
        commit: z.string().min(7),
        paths: z.array(z.string()).min(1),
        notes: z.string().optional(),
      })
    )
    .min(1),
});

/** Ownership decides what upgrades may touch. */
export const ownership = z.enum([
  /** Toolkit-owned. Upgrades replace it when unedited and report a conflict when edited. */
  "generated",
  /** Created once, then owned by the application. Upgrades never touch it. */
  "scaffold",
]);
export type Ownership = z.infer<typeof ownership>;

export const moduleManifest = z
  .object({
    schema: z.literal("cloudstech.module/v1"),
    id,
    capability: id,
    version: semverText,
    summary: z.string().min(1),
    framework: z.object({ id: z.enum(frameworkIds), range: z.string().min(1) }),
    runtime: z.object({ node: z.string().optional(), dart: z.string().optional() }).strict().default({}),
    requires: z
      .object({
        /** Target package.json dependencies that must already exist, as semver ranges. */
        packages: z.record(z.string(), z.string()).default({}),
        /** Target pubspec dependencies that must already exist ("any" accepts any constraint). */
        pubspec: z.record(z.string(), z.string()).default({}),
        /** Other toolkit modules that must be installed. */
        modules: z.record(z.string(), z.string()).default({}),
        /** Profile fields that must be set, as dot paths. */
        profile: z.array(z.string()).default([]),
      })
      .strict()
      .default({ packages: {}, pubspec: {}, modules: {}, profile: [] }),
    conflicts: z.array(id).default([]),
    /** Plan-time checks over profile and options: when `when` holds, `check` must hold. */
    assertions: z
      .array(z.object({ when: z.string().optional(), check: z.string(), message: z.string() }))
      .default([]),
    options: z
      .array(
        z.object({
          key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
          description: z.string(),
          /** A literal default, or "profile:<dot.path>" to read the project profile. */
          default: z.string().optional(),
          pattern: z.string().optional(),
        })
      )
      .default([]),
    /** Toolkit runtime packages vendored into the target as release tarballs. */
    packages: z.array(z.object({ name: z.string(), version: semverText })).default([]),
    dependencies: z.record(z.string(), z.string()).default({}),
    devDependencies: z.record(z.string(), z.string()).default({}),
    /** Dependencies that apply only when a condition holds, e.g. "profile.persistence.engine=kysely". */
    conditionalDependencies: z
      .array(z.object({ when: z.string(), dependencies: z.record(z.string(), z.string()) }))
      .default([]),
    env: z
      .array(
        z.object({
          /** May use template values, e.g. "{{options.envPrefix}}BUCKET". */
          name: z.string().regex(/^[A-Z{][A-Za-z0-9_.{}]*$/),
          required: z.boolean(),
          secret: z.boolean(),
          description: z.string(),
        })
      )
      .default([]),
    contracts: z.array(z.string()).default([]),
    files: z
      .array(
        z.object({
          source: relPath,
          target: relPath,
          ownership,
          /** Condition "dot.path=value" or "dot.path!=value" evaluated against the template context. */
          when: z.string().optional(),
        })
      )
      .min(1),
    patches: z
      .array(
        z.object({
          kind: z.literal("nest-module-import"),
          target: relPath,
          symbol: z.string().regex(/^[A-Za-z_$][\w$]*$/),
          from: z.string(),
        })
      )
      .default([]),
    migrations: z
      .array(
        z.object({
          id: id,
          engine: z.enum(["kysely", "sql"]),
          source: relPath,
          dir: relPath,
          name: z.string().regex(/^[a-z0-9_]+$/),
        })
      )
      .default([]),
    verify: z.array(z.enum(verificationProfileIds)).min(1),
    upgrades: z.array(z.object({ from: z.string(), notes: z.string() })).default([]),
    nextSteps: z.array(z.string()).default([]),
    provenance,
  })
  .strict();
export type ModuleManifest = z.infer<typeof moduleManifest>;

export const starterManifest = z
  .object({
    schema: z.literal("cloudstech.starter/v1"),
    id,
    version: semverText,
    summary: z.string(),
    framework: z.object({ id: z.enum(frameworkIds), version: z.string() }),
    runtime: z.object({ node: z.string().optional(), dart: z.string().optional() }).strict().default({}),
    /** Files that are renamed on creation (e.g. "gitignore" → ".gitignore", which npm strips). */
    renames: z.record(z.string(), z.string()).default({}),
    profile: z.record(z.string(), z.unknown()),
    verify: z.array(z.enum(verificationProfileIds)).min(1),
    nextSteps: z.array(z.string()).default([]),
    provenance: provenance.optional(),
  })
  .strict();
export type StarterManifest = z.infer<typeof starterManifest>;

export const capabilityManifest = z
  .object({
    schema: z.literal("cloudstech.capability/v1"),
    id,
    summary: z.string(),
    contract: z.string(),
    status: z.enum(["pilot", "stable", "deprecated"]),
  })
  .strict();
export type CapabilityManifest = z.infer<typeof capabilityManifest>;

export const projectProfile = z
  .object({
    schema: z.literal("cloudstech.profile/v1"),
    name: z.string().min(1),
    tenancy: z
      .object({
        mode: z.enum(["single", "organization"]),
        /** Single-owner apps: the constant owner key. Organization apps derive it per request. */
        ownerKey: z.string().default("owner"),
      })
      .strict(),
    persistence: z
      .object({
        engine: z.enum(["kysely", "memory", "none"]),
        migrationsDir: z.string().optional(),
        schema: z.string().regex(/^[a-z_][a-z0-9_]*$/).optional(),
        /** Command the app runs after adding a migration, e.g. type generation. */
        afterMigration: z.string().optional(),
      })
      .strict(),
    paths: z
      .object({
        nestModules: z.string().default("src"),
        nestAppModule: z.string().default("src/app.module.ts"),
        webLib: z.string().default("lib"),
        flutterLib: z.string().default("lib"),
        flutterTest: z.string().default("test"),
      })
      .strict()
      .default({
        nestModules: "src",
        nestAppModule: "src/app.module.ts",
        webLib: "lib",
        flutterLib: "lib",
        flutterTest: "test",
      }),
    web: z
      .object({
        /** "fetch": generated transport calls the API with fetch. "custom": the app supplies `requestImport`. */
        transport: z.enum(["fetch", "custom"]).default("fetch"),
        requestImport: z.string().optional(),
        apiBaseEnv: z.string().default("NEXT_PUBLIC_API_URL"),
        importAlias: z.string().default("@/"),
      })
      .strict()
      .optional(),
    flutter: z
      .object({
        package: z.string(),
        stateManagement: z.enum(["riverpod", "none"]).default("none"),
      })
      .strict()
      .optional(),
    design: z
      .object({
        /** The design skill agents must load for UI work in this app; null means the app has none. */
        skill: z.string().nullable().default(null),
        guidelines: z.array(z.string()).default([]),
      })
      .strict()
      .default({ skill: null, guidelines: [] }),
    /** Instruction files agents must read before changing this app, relative to the profile root. */
    instructions: z.array(z.string()).default([]),
    verification: z.object({ commands: z.array(z.string()).optional() }).strict().default({}),
  })
  .strict();
export type ProjectProfile = z.infer<typeof projectProfile>;

const fileRecord = z.object({
  path: z.string(),
  sha256: z.string().length(64),
  ownership: z.union([ownership, z.literal("migration"), z.literal("starter")]),
});
export type FileRecord = z.infer<typeof fileRecord>;

export const lockFile = z
  .object({
    schema: z.literal("cloudstech.lock/v1"),
    toolkit: z.string(),
    starter: z
      .object({ id: z.string(), version: z.string(), sha256: z.string(), createdAt: z.string(), verify: z.array(z.string()).default([]) })
      .nullable()
      .default(null),
    modules: z
      .record(
        z.string(),
        z.object({
          version: z.string(),
          capability: z.string(),
          artifact: z.object({ path: z.string(), sha256: z.string() }),
          packages: z.array(z.object({ name: z.string(), version: z.string(), file: z.string(), sha256: z.string() })),
          options: z.record(z.string(), z.string()),
          files: z.array(fileRecord),
          migrations: z.array(z.object({ id: z.string(), path: z.string(), sha256: z.string() })),
          patches: z.array(z.object({ kind: z.string(), target: z.string(), symbol: z.string() })),
          conflicts: z.array(z.string()).default([]),
          verify: z.array(z.string()).default([]),
          installedAt: z.string(),
          updatedAt: z.string(),
        })
      )
      .default({}),
    skills: z
      .record(z.string(), z.object({ version: z.string(), sha256: z.string(), dir: z.string() }))
      .default({}),
  })
  .strict();
export type LockFile = z.infer<typeof lockFile>;
export type ModuleLock = LockFile["modules"][string];

export const artifact = z.object({
  schema: z.literal("cloudstech.artifact/v1"),
  kind: z.enum(["module", "starter", "skill"]),
  id: z.string(),
  version: z.string(),
  manifest: z.unknown(),
  /** Relative path → UTF-8 content. Artifacts are text-only by design. */
  files: z.record(z.string(), z.string()),
});
export type Artifact = z.infer<typeof artifact>;

const versionEntry = z.object({ version: z.string(), artifact: z.string(), sha256: z.string().length(64) });

export const catalog = z.object({
  schema: z.literal("cloudstech.catalog/v1"),
  capabilities: z.array(
    z.object({ id: z.string(), summary: z.string(), contract: z.string(), status: z.string(), modules: z.array(z.string()) })
  ),
  modules: z.array(
    z.object({
      id: z.string(),
      capability: z.string(),
      framework: z.object({ id: z.string(), range: z.string() }),
      summary: z.string(),
      versions: z.array(versionEntry),
    })
  ),
  starters: z.array(
    z.object({
      id: z.string(),
      framework: z.object({ id: z.string(), version: z.string() }),
      summary: z.string(),
      versions: z.array(versionEntry),
    })
  ),
  skills: z.array(
    z.object({ id: z.string(), summary: z.string(), frameworks: z.array(z.string()), versions: z.array(versionEntry) })
  ),
  packages: z.array(z.object({ name: z.string(), version: z.string(), artifact: z.string(), sha256: z.string().length(64) })),
});
export type Catalog = z.infer<typeof catalog>;

// ─── Project level (multi-app repositories, ADR-0002) ─────────────────────────

/** A pinned asset reference: `<id>@<exact version>`. Compositions never use ranges (ADR-0003). */
export const assetRef = z
  .string()
  .regex(/^[a-z][a-z0-9-]*@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "Pin an exact version: <id>@<x.y.z>");

export const appRoles = ["backend", "web", "mobile"] as const;
export const appRole = z.enum(appRoles);
export type AppRole = z.infer<typeof appRole>;

/** A path inside the project: relative, no `..`. */
const projectPath = z
  .string()
  .min(1)
  .refine(
    (p) => !p.startsWith("/") && !/^[a-zA-Z]:/.test(p) && !p.split("/").includes("..") && p !== ".",
    "Paths must be relative, below the project root, and stay inside it"
  );
const hash = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * `.cloudstech/project.json` — the team's record of a multi-app project: which
 * apps exist, their roles and frameworks, and how they connect. Team-owned;
 * the toolkit writes it once (`project init` or a blueprint) and never edits
 * it afterwards. Single-app repositories do not need one.
 */
export const projectManifest = z
  .object({
    schema: z.literal("cloudstech.project/v1"),
    $comment: z.string().optional(),
    name: id,
    /** The blueprint the project was created from; null for adopted or hand-assembled projects. */
    blueprint: assetRef.nullable().default(null),
    apps: z.record(
      id,
      z
        .object({
          role: appRole,
          path: projectPath,
          framework: z.enum(frameworkIds),
          devPort: z.number().int().min(1024).max(65535).optional(),
        })
        .strict()
    ),
    capabilities: z.array(id).default([]),
    connections: z
      .array(z.object({ from: id, to: id, contract: z.string(), auth: z.enum(["none", "bearer", "cookie", "app-defined"]) }).strict())
      .default([]),
    presets: z
      .object({ ci: assetRef.nullable(), infra: assetRef.nullable() })
      .strict()
      .default({ ci: null, infra: null }),
  })
  .strict()
  .superRefine((project, ctx) => {
    const names = new Set(Object.keys(project.apps));
    const paths = Object.values(project.apps).map((a) => a.path);
    if (new Set(paths).size !== paths.length) ctx.addIssue({ code: "custom", path: ["apps"], message: "app paths must be unique" });
    for (const [i, a] of paths.entries()) {
      for (const b of paths.slice(i + 1)) {
        if (a.startsWith(b + "/") || b.startsWith(a + "/")) ctx.addIssue({ code: "custom", path: ["apps"], message: `apps may not be nested: ${a}, ${b}` });
      }
    }
    for (const [i, c] of project.connections.entries()) {
      if (!names.has(c.from) || !names.has(c.to)) ctx.addIssue({ code: "custom", path: ["connections", i], message: "connections reference declared apps" });
    }
  });
export type ProjectManifest = z.infer<typeof projectManifest>;

const resolvedAsset = z.object({ id, version: semverText, sha256: hash }).strict();

/**
 * `.cloudstech/project.lock.json` — the toolkit's record of what it resolved
 * and wrote at the project root. Toolkit-owned. It points to each app's
 * `kit.lock.json` and never copies module versions or per-file records.
 */
export const projectLock = z
  .object({
    schema: z.literal("cloudstech.project-lock/v1"),
    $comment: z.string().optional(),
    toolkit: z.string(),
    /** The catalog the last project-level operation resolved against; null when none was needed. */
    catalog: z.object({ source: z.string(), ref: z.string().optional(), sha256: hash }).strict().nullable(),
    blueprint: resolvedAsset.nullable(),
    apps: z.record(
      id,
      z
        .object({
          path: projectPath,
          framework: z.enum(frameworkIds),
          starter: resolvedAsset.nullable(),
          lock: projectPath,
        })
        .strict()
    ),
    presets: z.object({ ci: resolvedAsset.nullable(), infra: resolvedAsset.nullable() }).strict(),
    /** Contract id → the backend app providing it, the apps consuming it, and the module each app pins. */
    contracts: z.record(
      z.string(),
      z.object({ provider: id.nullable(), consumers: z.array(id), implementations: z.record(id, assetRef) }).strict()
    ),
    /** Root-level files only (workflows, infra, contracts map); app files are in each app's lock. */
    files: z.array(z.object({ path: projectPath, sha256: hash, ownership: z.enum(["generated", "scaffold"]), source: assetRef }).strict()),
    /** Steps that run after a file transaction commits (dependency installs) and did not finish. */
    pending: z.array(z.object({ app: id.optional(), step: z.string(), reason: z.string() }).strict()).default([]),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export type ProjectLock = z.infer<typeof projectLock>;
