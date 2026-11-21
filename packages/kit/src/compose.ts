import { projectManifest, type AppRole, type FrameworkId, type ProjectManifest } from "./schema";
import { evaluateCondition } from "./template";

/**
 * Resolve a blueprint plus a developer's selections into a project manifest
 * and the exact assets a `create` installs (docs/ARCHITECTURE.md §5, step 1).
 *
 * Pure — no catalog, no file system. `create <blueprint>` (blueprint.ts) calls
 * it with a released `cloudstech.blueprint/v1`; the draft tests call it with the
 * illustrative `v1alpha1` examples. Both satisfy `ComposableBlueprint`.
 */
export interface ComposableBlueprint {
  id: string;
  version: string;
  status: string;
  apps: Record<
    string,
    {
      role: AppRole;
      path: string;
      required: boolean;
      default: FrameworkId | "none";
      choices: { framework: FrameworkId; status: string; starter: string; modules: Record<string, string>; devPort?: number }[];
    }
  >;
  capabilities: { id: string; required: boolean; default?: boolean; roles: AppRole[] }[];
  assertions: { when?: string; check: string; message: string }[];
  connections: { from: string; to: string; contract: string; auth: "none" | "bearer" | "cookie" | "app-defined" }[];
  presets: { ci: string[]; infra: string[] };
}

export interface CompositionSelection {
  /** Project name; also the default directory. */
  name: string;
  /** App name → framework, or "none". Omitted apps take the blueprint default. */
  apps?: Record<string, FrameworkId | "none" | undefined>;
  /** Optional capability id → selected. Required capabilities cannot be turned off. */
  capabilities?: Record<string, boolean | undefined>;
  /** Presets are never implied: null (or omitted) means no CI / no infrastructure (ADR-0007, ADR-0008). */
  ci?: string | null;
  infra?: string | null;
}

export interface PlannedAsset {
  kind: "blueprint" | "starter" | "module" | "ci-preset" | "infra-preset";
  ref: string;
  app?: string;
  /** Lifecycle of the blueprint choice that supplies it; only pilot/stable can be built. */
  status: string;
}

export interface CompositionResult {
  project: ProjectManifest | undefined;
  assets: PlannedAsset[];
  /** Real incompatibilities. Nothing is written while any exist. */
  blockers: string[];
  /** Informational: skipped optional capabilities, unbuilt choices. */
  notes: string[];
  /** True only when the blueprint, starters and modules are released (pilot or stable); preset status is checked against the catalog. */
  buildable: boolean;
}

const BUILDABLE = new Set(["pilot", "stable"]);

export function resolveComposition(blueprint: ComposableBlueprint, selection: CompositionSelection): CompositionResult {
  const blockers: string[] = [];
  const notes: string[] = [];
  const assets: PlannedAsset[] = [{ kind: "blueprint", ref: `${blueprint.id}@${blueprint.version}`, status: blueprint.status }];

  if (!/^[a-z][a-z0-9-]*$/.test(selection.name)) blockers.push(`Project name "${selection.name}" must be lower-case kebab-case.`);
  for (const name of Object.keys(selection.apps ?? {})) {
    if (!blueprint.apps[name]) blockers.push(`Blueprint ${blueprint.id} has no app "${name}" (apps: ${Object.keys(blueprint.apps).join(", ")}).`);
  }

  // 1. Choose a framework per app.
  const chosen: Record<string, FrameworkId | "none"> = {};
  for (const [name, app] of Object.entries(blueprint.apps)) {
    const wanted = selection.apps?.[name] ?? app.default;
    if (wanted === "none") {
      if (app.required) blockers.push(`${name} (${app.role}) is required by ${blueprint.id}.`);
      chosen[name] = "none";
      continue;
    }
    if (!app.choices.some((c) => c.framework === wanted)) {
      blockers.push(`${wanted} is not a supported ${app.role} for ${blueprint.id} (choose ${app.choices.map((c) => c.framework).join(", ")}${app.required ? "" : " or none"}).`);
      chosen[name] = "none";
      continue;
    }
    chosen[name] = wanted;
  }
  const present = Object.entries(chosen).filter(([, framework]) => framework !== "none").map(([name]) => name);
  const presentRoles = new Set(present.map((name) => blueprint.apps[name]!.role));

  // 2. Decide capabilities. Optional ones whose roles are all absent are skipped, not failed,
  //    unless the developer asked for them explicitly.
  const active: Record<string, boolean> = {};
  for (const capability of blueprint.capabilities) {
    const explicit = selection.capabilities?.[capability.id];
    if (capability.required && explicit === false) blockers.push(`${capability.id} is required by ${blueprint.id} and cannot be turned off.`);
    let on = capability.required || (explicit ?? capability.default ?? false);
    if (on && !capability.roles.some((role) => presentRoles.has(role))) {
      if (explicit) blockers.push(`${capability.id} needs a ${capability.roles.join(" or ")} app.`);
      else notes.push(`${capability.id} skipped: no ${capability.roles.join(" or ")} app selected.`);
      on = false;
    }
    active[capability.id] = on;
  }
  for (const id of Object.keys(selection.capabilities ?? {})) {
    if (!blueprint.capabilities.some((c) => c.id === id)) blockers.push(`Blueprint ${blueprint.id} has no capability "${id}".`);
  }

  // 3. Cross-app rules, in the engine's existing condition syntax.
  const context = { apps: chosen, capabilities: Object.fromEntries(Object.entries(active).map(([k, v]) => [k, String(v)])) };
  for (const assertion of blueprint.assertions) {
    if ((!assertion.when || evaluateCondition(assertion.when, context)) && !evaluateCondition(assertion.check, context)) {
      blockers.push(assertion.message);
    }
  }

  // 4. Starters and modules for every present app.
  const apps: ProjectManifest["apps"] = {};
  for (const name of present) {
    const app = blueprint.apps[name]!;
    const choice = app.choices.find((c) => c.framework === chosen[name])!;
    if (!BUILDABLE.has(choice.status)) notes.push(`${name}: ${choice.framework} is ${choice.status} in ${blueprint.id}@${blueprint.version}.`);
    assets.push({ kind: "starter", ref: choice.starter, app: name, status: choice.status });
    for (const capability of blueprint.capabilities.filter((c) => active[c.id] && c.roles.includes(app.role))) {
      const module = choice.modules[capability.id];
      if (!module) blockers.push(`${capability.id} has no ${choice.framework} implementation in ${blueprint.id}@${blueprint.version}.`);
      else assets.push({ kind: "module", ref: module, app: name, status: choice.status });
    }
    apps[name] = { role: app.role, path: app.path, framework: choice.framework, ...(choice.devPort ? { devPort: choice.devPort } : {}) };
  }

  // 5. Presets: explicit only, and only ones the blueprint declares compatible.
  for (const [kind, ref, allowed] of [
    ["ci-preset", selection.ci ?? null, blueprint.presets.ci],
    ["infra-preset", selection.infra ?? null, blueprint.presets.infra],
  ] as const) {
    if (ref === null) continue;
    if (!allowed.includes(ref)) blockers.push(`${ref} is not declared compatible with ${blueprint.id}@${blueprint.version} (known: ${allowed.join(", ") || "none"}).`);
    else assets.push({ kind, ref, status: "unresolved" }); // preset lifecycle comes from its own manifest in the catalog
  }

  if (blockers.length) return { project: undefined, assets, blockers, notes, buildable: false };

  const project = projectManifest.parse({
    schema: "cloudstech.project/v1",
    name: selection.name,
    blueprint: `${blueprint.id}@${blueprint.version}`,
    apps,
    capabilities: blueprint.capabilities.filter((c) => active[c.id]).map((c) => c.id),
    connections: blueprint.connections.filter((c) => present.includes(c.from) && present.includes(c.to)),
    presets: { ci: selection.ci ?? null, infra: selection.infra ?? null },
  });
  const buildable = BUILDABLE.has(blueprint.status) && assets.every((a) => a.kind.endsWith("preset") || BUILDABLE.has(a.status));
  return { project, assets, blockers, notes, buildable };
}
