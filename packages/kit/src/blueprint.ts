import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { resolveBlueprint, resolveModule, type OpenCatalog } from "./catalog";
import { installAppDependencies, mergeDeep, renderStarter, type Finding } from "./commands";
import { resolveComposition } from "./compose";
import { applyInstall, planInstall } from "./install";
import { JOURNAL_FILE, Journal, KIT_DIR, LOCK_FILE, PROFILE_FILE, readLock } from "./project";
import {
  projectLock,
  type AppRole,
  type BlueprintManifest,
  type FrameworkId,
  type ProjectLock,
  type ProjectManifest,
} from "./schema";
import { CONTRACTS_FILE, contractsFileContent } from "./contracts";
import { evaluateCondition, render } from "./template";
import { KitError, findUp, sha256, stableJson, toPosix, toolkitVersion } from "./util";
import { PROJECT_FILE, PROJECT_LOCK_FILE, deriveProjectLock, findWorkspaceRoot, readProjectLock, readProjectManifest } from "./workspace";

/**
 * `create <blueprint> <name>` (docs/ARCHITECTURE.md §5, ADR-0004, ADR-0006).
 *
 * 1. Resolve: selections → `resolveComposition` (pure). Blocked combinations fail here.
 * 2. Plan: the whole project is built in a scratch staging directory with the ordinary
 *    starter and module engine. Blockers from every app are collected before the target
 *    is touched; `--dry-run` stops after this step.
 * 3. Apply: every staged file is copied into the target under ONE project-root journal.
 *    Any failure rolls the whole project back; a killed process leaves the journal for
 *    `kit recover`, which also removes the directories it created.
 * 4. Post-commit: dependency installs. Not transactional; failures go to
 *    `project.lock.json → pending`, and `clouds-kit project install` re-runs them.
 */

type Log = (line: string) => void;

const ROLE_FLAGS: Record<AppRole, string> = { backend: "--backend", web: "--web", mobile: "--mobile" };
const ROLE_ORDER: AppRole[] = ["backend", "web", "mobile"];

/** Apps in role order (backend, web, mobile): released manifests store keys sorted, which is not reading order. */
function appsInOrder<T extends { role: AppRole }>(apps: Record<string, T>): [string, T][] {
  return Object.entries(apps).sort(([, a], [, b]) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

export interface Prompter {
  ask(question: string): Promise<string>;
  /** Context printed between questions (toolkit 0.5.1); optional so tests can answer without it. */
  note?(line: string): void;
}

export interface BlueprintSelection {
  /** From --backend / --web / --mobile: a framework id or "none". */
  roles: Partial<Record<AppRole, string>>;
  with: string[];
  without: string[];
  /** Accept the blueprint's defaults for every choice not given as a flag. */
  yes: boolean;
}

export interface PlannedFile {
  path: string;
  ownership: string;
}

export interface BlueprintPlan {
  blueprint: string;
  name: string;
  root: string;
  project: ProjectManifest;
  apps: {
    name: string;
    role: AppRole;
    framework: FrameworkId;
    path: string;
    starter: string;
    devUrl?: string;
    modules: string[];
    examples: string[];
    env: string[];
    files: PlannedFile[];
    nextSteps: string[];
  }[];
  rootFiles: PlannedFile[];
  notes: string[];
  nextSteps: string[];
  /** Journal writes the apply step performs (the test failpoints count these). */
  writes: number;
}

// ─── selections ───────────────────────────────────────────────────────────────

/**
 * Turn flags (and, on a TTY, answers) into a composition selection. Without a TTY,
 * every app needs a role flag unless `--yes` accepts the defaults: automation never
 * creates apps nobody chose (ADR-0004).
 */
export async function resolveSelection(
  bp: BlueprintManifest,
  selection: BlueprintSelection,
  prompter?: Prompter
): Promise<{ apps: Record<string, FrameworkId | "none">; capabilities: Record<string, boolean> }> {
  const appOfRole = new Map(Object.entries(bp.apps).map(([name, app]) => [app.role, name]));
  for (const role of Object.keys(selection.roles) as AppRole[]) {
    if (!appOfRole.has(role)) throw new KitError(`${bp.id} has no ${role} app; remove ${ROLE_FLAGS[role]}`);
  }
  const optionsOf = (name: string) => {
    const app = bp.apps[name]!;
    return [...app.choices.map((c) => c.framework), ...(app.required ? [] : ["none"])];
  };
  const apps: Record<string, FrameworkId | "none"> = {};
  const missing: string[] = [];
  const label = (name: string, role: AppRole) => (name === role ? name : `${name} (${role})`);
  const roleNoun: Record<AppRole, string> = { backend: "an API", web: "a web app", mobile: "a mobile app" };
  let introduced = false;
  for (const [name, app] of appsInOrder(bp.apps)) {
    const given = selection.roles[app.role];
    if (given !== undefined) apps[name] = given as FrameworkId | "none";
    else if (selection.yes) apps[name] = app.default;
    else if (prompter) {
      const options = optionsOf(name);
      if (!introduced) {
        introduced = true;
        prompter.note?.(`${bp.id} ${bp.version}: ${bp.summary}`);
        prompter.note?.("Choose the apps. Enter keeps the default (the capital letter or the value in brackets).");
        prompter.note?.(
          `To skip these questions next time, pass ${appsInOrder(bp.apps)
            .filter(([, a]) => !a.required || a.choices.length > 1)
            .map(([, a]) => `${ROLE_FLAGS[a.role]} ${a.choices[0]!.framework}|none`)
            .join(" ")}, or --yes for the defaults.`
        );
      }
      // A required app with a single choice is not a question.
      if (options.length === 1) {
        apps[name] = options[0] as FrameworkId;
        prompter.note?.(`  ${label(name, app.role)}: ${options[0]} (required)`);
        continue;
      }
      // An optional app with one framework is a yes/no question: "Add a mobile app (flutter)? [y/N]".
      // The framework name and "none" are still accepted as answers.
      if (options.length === 2 && options[1] === "none") {
        const framework = options[0] as FrameworkId;
        const yesByDefault = app.default !== "none";
        for (;;) {
          const answer = (await prompter.ask(`  Add ${roleNoun[app.role]} (${framework})? [${yesByDefault ? "Y/n" : "y/N"}]: `)).trim().toLowerCase();
          if (answer === "") apps[name] = yesByDefault ? framework : "none";
          else if (["y", "yes", framework].includes(answer)) apps[name] = framework;
          else if (["n", "no", "none"].includes(answer)) apps[name] = "none";
          else {
            prompter.note?.("    Answer y or n.");
            continue;
          }
          break;
        }
        prompter.note?.(`    → ${label(name, app.role)}: ${apps[name] === "none" ? "none" : `${framework}, in ${app.path}`}`);
        continue;
      }
      for (;;) {
        const answer = (await prompter.ask(`  ${label(name, app.role)} — ${options.join(" | ")} [${app.default}]: `)).trim() || app.default;
        if (options.includes(answer)) {
          apps[name] = answer as FrameworkId | "none";
          break;
        }
        prompter.note?.(`    Choose one of: ${options.join(", ")}`);
      }
    } else missing.push(`  ${ROLE_FLAGS[app.role]} ${optionsOf(name).join("|")}   (${name}; default ${app.default})`);
  }
  if (introduced) prompter?.note?.("");
  if (missing.length) {
    throw new KitError(`${bp.id}: choose every app with a flag (no terminal to ask on)`, [
      ...missing,
      `or --yes to accept the defaults (${appsInOrder(bp.apps).map(([, a]) => a).map((a) => `${ROLE_FLAGS[a.role]} ${a.default}`).join(" ")})`,
    ]);
  }

  const capabilities: Record<string, boolean> = {};
  for (const id of selection.with) capabilities[id] = true;
  for (const id of selection.without) {
    if (capabilities[id]) throw new KitError(`--with ${id} and --without ${id} contradict each other`);
    capabilities[id] = false;
  }
  if (prompter && !selection.yes) {
    for (const capability of bp.capabilities.filter((c) => !c.required && capabilities[c.id] === undefined)) {
      const fallback = capability.default ?? false;
      const answer = (await prompter.ask(`${capability.id} — ${capability.description} [${fallback ? "Y/n" : "y/N"}]: `)).trim().toLowerCase();
      capabilities[capability.id] = answer ? answer.startsWith("y") : fallback;
    }
  }
  return { apps, capabilities };
}

// ─── staging ──────────────────────────────────────────────────────────────────

async function walkFiles(root: string, dir = root): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkFiles(root, path)));
    else if (entry.isFile()) out.push(toPosix(relative(root, path)));
  }
  return out;
}

async function put(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

/** `--set path=value` applies to every app; `--set <app>:path=value` to one. */
function setsFor(app: string, sets: Record<string, string>, apps: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(sets)) {
    const colon = key.indexOf(":");
    if (colon < 0) out[key] = value;
    else {
      const target = key.slice(0, colon);
      if (!apps.includes(target)) throw new KitError(`--set ${key}: no app "${target}" in this project (apps: ${apps.join(", ")})`);
      if (target === app) out[key.slice(colon + 1)] = value;
    }
  }
  return out;
}

export async function createFromBlueprint(input: {
  open: OpenCatalog;
  blueprint: string;
  version?: string;
  name: string;
  dir: string;
  selection: BlueprintSelection;
  sets: Record<string, string>;
  examples: boolean;
  packageManager?: string;
  install: boolean;
  dryRun: boolean;
  prompter?: Prompter;
  log: Log;
}): Promise<{ plan: BlueprintPlan; pending: ProjectLock["pending"] }> {
  const { open, log } = input;
  const root = resolve(input.dir);
  const { manifest: bp, artifact, entry } = await resolveBlueprint(open, input.blueprint, input.version);
  const ref = `${bp.id}@${bp.version}`;
  const source = (path: string) => {
    const content = artifact.files[path];
    if (content === undefined) throw new KitError(`${ref} artifact is missing files/${path}`);
    return content;
  };

  // Target checks before anything else, so a doomed create never stages.
  if (existsSync(root) && (await readdir(root)).length) throw new KitError(`${root} exists and is not empty`);
  const enclosing = findWorkspaceRoot(dirname(root)) ?? findUp(dirname(root), [PROFILE_FILE]);
  if (enclosing) throw new KitError(`${root} is inside an existing CloudsKit project or app (${enclosing})`, ["Create the project somewhere else; nested projects are not supported."]);

  // 1. Resolve.
  const chosen = await resolveSelection(bp, input.selection, input.prompter);
  const composition = resolveComposition(bp, { name: input.name, apps: chosen.apps, capabilities: chosen.capabilities });
  if (!composition.blockers.length && !composition.buildable) {
    composition.blockers.push(`${ref} offers a choice that is not built yet: ${composition.notes.join("; ")}`);
  }
  if (composition.blockers.length || !composition.project) {
    throw new KitError(`Cannot create ${input.name} from ${ref} — nothing was written`, composition.blockers);
  }
  const project = composition.project;
  const present = appsInOrder(project.apps).map(([name]) => name);

  // 2. Plan: build the whole project in staging.
  const staging = await mkdtemp(join(tmpdir(), "clouds-kit-blueprint-"));
  try {
    const blockers: string[] = [];
    const plan: BlueprintPlan = { blueprint: ref, name: input.name, root, project, apps: [], rootFiles: [], notes: composition.notes, nextSteps: [], writes: 0 };
    const devUrl = (port: number | undefined) => (port ? `http://localhost:${port}` : "");
    const projectFiles: ProjectLock["files"] = [];
    const appContext: Record<string, Record<string, string>> = {};

    // Profiles first: a client's wiring needs the backend's final port.
    const rendered = new Map<string, Awaited<ReturnType<typeof renderStarter>>>();
    for (const name of present) {
      const app = bp.apps[name]!;
      const choice = app.choices.find((c) => c.framework === project.apps[name]!.framework)!;
      const overrides = mergeDeep({}, choice.profile);
      if (choice.devPort) mergeDeep(overrides, { server: { port: choice.devPort } });
      const [starterId, starterVersion] = choice.starter.split("@") as [string, string];
      try {
        const starter = await renderStarter({
          open,
          starter: starterId,
          version: starterVersion,
          name: `${input.name}-${name}`,
          profile: overrides,
          sets: setsFor(name, input.sets, present),
        });
        rendered.set(name, starter);
        // The final profile owns the port (a `--set api:server.port=…` wins over the blueprint).
        const port = starter.profile.server?.port ?? choice.devPort;
        if (port) project.apps[name]!.devPort = port;
        else delete project.apps[name]!.devPort;
      } catch (error) {
        const e = error as KitError;
        blockers.push(`${name}: ${e.message}${e.details?.length ? ` (${e.details.join("; ")})` : ""}`);
      }
    }
    for (const name of Object.keys(bp.apps)) {
      const a = project.apps[name];
      appContext[name] = { present: String(!!a), path: a?.path ?? "", framework: a?.framework ?? "none", devUrl: devUrl(a?.devPort) };
    }
    const baseContext = { project: { name: input.name }, blueprint: { id: bp.id, version: bp.version }, apps: appContext };

    for (const name of present) {
      const starter = rendered.get(name);
      if (!starter) continue;
      const app = bp.apps[name]!;
      const choice = app.choices.find((c) => c.framework === project.apps[name]!.framework)!;
      const appRoot = join(staging, app.path);
      for (const [path, content] of starter.files) await put(join(appRoot, path), content);
      await put(join(appRoot, PROFILE_FILE), stableJson(starter.profile));
      await put(join(appRoot, LOCK_FILE), stableJson({ ...starter.lock, toolkit: toolkitVersion }));

      const summary: BlueprintPlan["apps"][number] = {
        name,
        role: app.role,
        framework: choice.framework,
        path: app.path,
        starter: choice.starter,
        ...(project.apps[name]!.devPort ? { devUrl: devUrl(project.apps[name]!.devPort) } : {}),
        modules: [],
        examples: [],
        env: [],
        files: [],
        nextSteps: [...starter.nextSteps],
      };

      // Modules, through the ordinary planner and installer (no installs, no failpoints).
      for (const capability of bp.capabilities.filter((c) => project.capabilities.includes(c.id) && c.roles.includes(app.role))) {
        const moduleRef = choice.modules[capability.id]!;
        const [moduleId, moduleVersion] = moduleRef.split("@") as [string, string];
        const resolved = await resolveModule(open, moduleId, moduleVersion);
        const modulePlan = await planInstall({ root: appRoot, open, resolved, kind: "add", overrides: choice.moduleOptions?.[capability.id] ?? {} });
        if (modulePlan.blockers.length) {
          blockers.push(...modulePlan.blockers.map((b) => `${name}: ${moduleRef}: ${b}`));
          continue;
        }
        await applyInstall({ root: appRoot, plan: modulePlan, install: false, log: () => {}, failpoints: false });
        summary.modules.push(moduleRef);
        summary.env.push(...modulePlan.env.filter((e) => e.action === "add").map((e) => `${e.name}${e.secret ? " (secret)" : ""}`));
        summary.nextSteps.push(...modulePlan.nextSteps);
      }

      // App-owned examples, rendered against the final profile.
      const context = { ...baseContext, app: { name, fullName: `${input.name}-${name}`, dartName: `${input.name}-${name}`.replace(/-/g, "_"), path: app.path }, profile: starter.profile };
      for (const example of input.examples ? choice.examples.filter((e) => e.default) : []) {
        for (const file of example.files) {
          if (file.when && !evaluateCondition(file.when, context)) continue;
          const target = render(file.target, context, `${ref} example path`);
          const path = toPosix(join(app.path, target));
          if (existsSync(join(staging, path))) {
            const moduleFiles = new Set(Object.values((await readLock(appRoot)).modules).flatMap((m) => m.files.map((f) => f.path)));
            const replaceable = file.replaces === true && starter.files.some(([p]) => p === target) && !moduleFiles.has(target);
            if (!replaceable) {
              blockers.push(`${name}: example ${example.id} would overwrite ${target}${file.replaces ? " (only starter files can be replaced)" : ""}`);
              continue;
            }
          }
          const content = render(source(file.source), context, `${ref}/${file.source}`);
          await put(join(staging, path), content);
          projectFiles.push({ path, sha256: sha256(content), ownership: "example", source: ref });
        }
        summary.examples.push(example.id);
      }

      // Blueprint-level environment documentation.
      const vars = bp.environment.filter((v) => v.app === name);
      if (vars.length) {
        const envPath = join(appRoot, ".env.example");
        const current = existsSync(envPath) ? await readFile(envPath, "utf8") : "";
        const missingVars = vars.filter((v) => !new RegExp(`^${v.name}=`, "m").test(current));
        if (missingVars.length) {
          const block = [
            `# ${ref} blueprint`,
            ...missingVars.flatMap((v) => [
              `# ${v.description}${v.secret ? " (secret: never commit a value)" : ""}`,
              `${v.name}=${v.secret ? "" : render(v.devValue ?? "", baseContext, `${ref} environment ${v.name}`)}`,
            ]),
          ].join("\n");
          await writeFile(envPath, (current && !current.endsWith("\n") ? current + "\n" : current) + (current ? "\n" : "") + block + "\n");
          summary.env.push(...missingVars.map((v) => `${v.name}${v.secret ? " (secret)" : ""}`));
        }
      }
      plan.apps.push(summary);
    }

    if (blockers.length) throw new KitError(`Cannot create ${input.name} from ${ref} — nothing was written`, blockers);

    // Root files, then the project records.
    for (const file of bp.files) {
      if (file.when && !evaluateCondition(file.when, baseContext)) continue;
      const path = render(file.target, baseContext, `${ref} path`);
      const content = render(source(file.source), baseContext, `${ref}/${file.source}`);
      await put(join(staging, path), content);
      projectFiles.push({ path, sha256: sha256(content), ownership: file.ownership, source: ref });
    }
    await put(join(staging, PROJECT_FILE), stableJson(project));
    const seed = projectLock.parse({
      schema: "cloudskit.project-lock/v1",
      toolkit: toolkitVersion,
      catalog: null,
      blueprint: { id: bp.id, version: bp.version, sha256: entry.sha256 },
      apps: {},
      presets: { ci: null, infra: null },
      contracts: {},
      files: [],
      pending: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const lock = await deriveProjectLock(staging, project, seed, open);
    const contracts = contractsFileContent(lock.contracts);
    await put(join(staging, CONTRACTS_FILE), contracts);
    projectFiles.push({ path: CONTRACTS_FILE, sha256: sha256(contracts), ownership: "generated", source: ref });
    lock.files = projectFiles.sort((a, b) => a.path.localeCompare(b.path));
    await put(join(staging, PROJECT_LOCK_FILE), stableJson(lock));

    // Describe what will be written.
    const ownershipOf = new Map<string, string>(projectFiles.map((f) => [f.path, f.ownership]));
    for (const summary of plan.apps) {
      const appLock = await readLock(join(staging, summary.path));
      for (const module of Object.values(appLock.modules)) for (const f of module.files) ownershipOf.set(`${summary.path}/${f.path}`, f.ownership);
      for (const path of await walkFiles(join(staging, summary.path))) {
        const full = `${summary.path}/${path}`;
        summary.files.push({ path: full, ownership: ownershipOf.get(full) ?? (path.startsWith(`${KIT_DIR}/vendor/`) ? "vendored" : path.startsWith(`${KIT_DIR}/`) ? "record" : "starter") });
      }
    }
    const appPaths = plan.apps.map((a) => a.path);
    const order = [
      ...plan.apps.flatMap((a) => a.files.map((f) => f.path)),
      ...(await walkFiles(staging)).filter((p) => !appPaths.some((a) => p.startsWith(`${a}/`)) && ![PROJECT_FILE, PROJECT_LOCK_FILE, CONTRACTS_FILE].includes(p)),
      PROJECT_FILE,
      CONTRACTS_FILE,
      PROJECT_LOCK_FILE, // last: its presence means the composition finished
    ];
    plan.rootFiles = order.slice(plan.apps.reduce((n, a) => n + a.files.length, 0)).map((path) => ({ path, ownership: ownershipOf.get(path) ?? "record" }));
    plan.writes = order.length;
    plan.nextSteps = bp.nextSteps.map((step) => render(step, baseContext, `${ref} next step`));
    if (input.dryRun) return { plan, pending: [] };

    // 3. Apply: one journal over the whole project.
    const createdRoot = !existsSync(root);
    await mkdir(root, { recursive: true });
    const journal = await Journal.begin(root, `create ${ref} ${input.name}`, { createdRoot });
    try {
      for (const path of order) await journal.copy(join(staging, path), join(root, path));
      await journal.commit();
    } catch (error) {
      const restored = await journal.rollback();
      if (createdRoot) await rm(root, { recursive: true, force: true });
      const reason = error instanceof KitError ? error : new KitError((error as Error).message);
      throw new KitError(`${reason.message} — rolled back ${restored.length} path(s); nothing was created`, reason.details);
    }

    // 4. Post-commit installs.
    const pending = await installApps(root, project, input.install, input.packageManager, log);
    if (pending.length) await recordPending(root, pending);
    return { plan, pending };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

// ─── post-commit steps ────────────────────────────────────────────────────────

async function installApps(root: string, project: ProjectManifest, install: boolean, packageManager: string | undefined, log: Log) {
  const pending: ProjectLock["pending"] = [];
  for (const [name, app] of Object.entries(project.apps)) {
    const appRoot = join(root, app.path);
    const step = existsSync(join(appRoot, "package.json")) ? `${packageManager ?? "npm"} install` : existsSync(join(appRoot, "pubspec.yaml")) ? "flutter pub get" : undefined;
    if (!step) continue;
    if (!install) {
      pending.push({ app: name, step, reason: "skipped (--no-install)" });
      continue;
    }
    try {
      await installAppDependencies(appRoot, packageManager, log);
    } catch (error) {
      const e = error as KitError;
      log(`! ${name}: ${e.message}`);
      pending.push({ app: name, step, reason: [e.message, ...(e.details ?? []).slice(-2)].join(" — ").slice(0, 400) });
    }
  }
  return pending;
}

async function recordPending(root: string, pending: ProjectLock["pending"]): Promise<void> {
  const lock = await readProjectLock(root);
  if (!lock) return;
  const journal = await Journal.begin(root, "record pending post-commit steps", { failpoints: false });
  try {
    await journal.write(join(root, PROJECT_LOCK_FILE), stableJson({ ...lock, pending, updatedAt: new Date().toISOString() }));
    await journal.commit();
  } catch (error) {
    await journal.rollback();
    throw error;
  }
}

/** `clouds-kit project install`: run every pending install step (or all with `all`), then clear what succeeded. */
export async function installProject(root: string, all: boolean, log: Log): Promise<ProjectLock["pending"]> {
  const manifest = await readProjectManifest(root);
  const lock = await readProjectLock(root);
  if (existsSync(join(root, JOURNAL_FILE))) throw new KitError("An operation at the project root did not finish; run `clouds-kit kit recover` first");
  const wanted = all ? Object.keys(manifest.apps) : [...new Set((lock?.pending ?? []).map((p) => p.app).filter((a): a is string => !!a))];
  if (!wanted.length) {
    log("Nothing pending.");
    return [];
  }
  const pmOf = (app: string) => lock?.pending.find((p) => p.app === app && / install$/.test(p.step))?.step.split(" ")[0];
  const remaining: ProjectLock["pending"] = (lock?.pending ?? []).filter((p) => !p.app || !wanted.includes(p.app));
  for (const name of wanted) {
    const app = manifest.apps[name];
    if (!app) continue;
    const subset: ProjectManifest = { ...manifest, apps: { [name]: app } };
    remaining.push(...(await installApps(root, subset, true, pmOf(name), log)));
  }
  if (lock) await recordPending(root, remaining);
  for (const p of remaining) log(`! still pending in ${p.app}: ${p.step} — ${p.reason}`);
  if (!remaining.length) log("All install steps finished.");
  return remaining;
}

// ─── description ──────────────────────────────────────────────────────────────

export function describeBlueprintPlan(plan: BlueprintPlan): string[] {
  const lines = [`Create ${plan.name} from ${plan.blueprint} in ${plan.root}`];
  for (const app of plan.apps) {
    const counts = new Map<string, number>();
    for (const f of app.files) counts.set(f.ownership, (counts.get(f.ownership) ?? 0) + 1);
    lines.push(
      "",
      `${app.name} (${app.role}) — ${app.framework} at ${app.path}${app.devUrl ? `, dev ${app.devUrl}` : ""}`,
      `  starter   ${app.starter}`,
      ...app.modules.map((m) => `  module    ${m}`),
      ...app.examples.map((e) => `  example   ${e} (app-owned)`),
      `  files     ${app.files.length} (${[...counts].map(([k, v]) => `${v} ${k}`).join(", ")})`,
      ...(app.env.length ? [`  env       ${app.env.join(", ")}  (.env.example)`] : [])
    );
  }
  if (plan.project.connections.length) {
    lines.push("", "Connections:");
    for (const c of plan.project.connections) {
      const to = plan.apps.find((a) => a.name === c.to);
      lines.push(`  ${c.from} → ${c.to}  ${c.contract}, auth ${c.auth}${to?.devUrl ? `, dev ${to.devUrl}` : ""}`);
    }
  }
  lines.push("", "Project files:", ...plan.rootFiles.map((f) => `  ${f.ownership.padEnd(10)} ${f.path}`));
  if (plan.notes.length) lines.push("", "Notes:", ...plan.notes.map((n) => `  • ${n}`));
  lines.push("", `${plan.writes} files in one transaction.`);
  return lines;
}
