import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import type { OpenCatalog } from "./catalog";
import { doctor, type Finding } from "./commands";
import { CONTRACTS_FILE, checkContractCompatibility, contractsFileContent } from "./contracts";
import { JOURNAL_FILE, Journal, KIT_DIR, LOCK_FILE, PROFILE_FILE, assertNoJournal, fileHash, inspectProject, readLock, recover } from "./project";
import {
  projectLock,
  projectManifest,
  type AppRole,
  type FrameworkId,
  type ProjectLock,
  type ProjectManifest,
} from "./schema";
import { KitError, findUp, readJson, sha256, stableJson, toPosix, toolkitVersion } from "./util";

/**
 * The project level of a multi-app repository (ADR-0002, ADR-0006).
 *
 * `.cloudstech/project.json` (team-owned) lists the apps; `project.lock.json`
 * (toolkit-owned) points to each app's own lock and records the contract map.
 * Per-app profiles and locks stay authoritative for each app.
 */

export const PROJECT_FILE = `${KIT_DIR}/project.json`;
export const PROJECT_LOCK_FILE = `${KIT_DIR}/project.lock.json`;
type Log = (line: string) => void;

export function findWorkspaceRoot(start: string): string | undefined {
  return findUp(start, [PROJECT_FILE]);
}

export function readProjectManifest(root: string): Promise<ProjectManifest> {
  return readJson(join(root, PROJECT_FILE), projectManifest, PROJECT_FILE);
}

export async function readProjectLock(root: string): Promise<ProjectLock | undefined> {
  if (!existsSync(join(root, PROJECT_LOCK_FILE))) return undefined;
  return readJson(join(root, PROJECT_LOCK_FILE), projectLock, PROJECT_LOCK_FILE);
}

const inside = (parent: string, child: string) => {
  const rel = relative(parent, child);
  return !rel.startsWith("..") && !isAbsolute(rel);
};

// ─── frameworks and roles ─────────────────────────────────────────────────────

/** The most specific framework wins: a Next.js app also depends on React; a NestJS app may depend on Express. */
const SPECIFICITY: FrameworkId[] = ["nextjs", "react-native", "nestjs", "express", "react", "flutter"];

export function primaryFramework(frameworks: Record<string, string>): FrameworkId | undefined {
  return SPECIFICITY.find((id) => id in frameworks);
}

export const ROLE_OF: Record<FrameworkId, AppRole> = {
  nestjs: "backend",
  express: "backend",
  nextjs: "web",
  react: "web",
  flutter: "mobile",
  "react-native": "mobile",
};

// ─── discovery ────────────────────────────────────────────────────────────────

export interface DiscoveredApp {
  name: string;
  path: string;
  framework: FrameworkId;
  role: AppRole;
  hasProfile: boolean;
}

const SKIP_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage", "releases", "vendor"]);

async function detectApp(root: string, dir: string): Promise<Omit<DiscoveredApp, "name"> | undefined> {
  if (!existsSync(join(dir, "package.json")) && !existsSync(join(dir, "pubspec.yaml"))) return undefined;
  let framework: FrameworkId | undefined;
  try {
    framework = primaryFramework((await inspectProject(dir)).frameworks);
  } catch {
    return undefined; // unreadable manifest or a non-semver dependency spec: not an app we can classify
  }
  if (!framework) return undefined;
  return { path: toPosix(relative(root, dir)), framework, role: ROLE_OF[framework], hasProfile: existsSync(join(dir, PROFILE_FILE)) };
}

const toId = (value: string) => {
  const id = value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return /^[a-z]/.test(id) ? id : `app-${id || "x"}`;
};

/** Directories below the root (not the root itself) whose package.json/pubspec.yaml names a supported framework. */
export async function discoverApps(root: string, maxDepth = 3): Promise<DiscoveredApp[]> {
  const found: Omit<DiscoveredApp, "name">[] = [];
  async function walk(dir: string, depth: number) {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      const path = join(dir, entry.name);
      const app = await detectApp(root, path);
      if (app) found.push(app); // never descend into an app (Flutter's example/, nested packages)
      else if (depth < maxDepth) await walk(path, depth + 1);
    }
  }
  await walk(root, 1);
  return nameApps(found);
}

function nameApps(apps: Omit<DiscoveredApp, "name">[]): DiscoveredApp[] {
  const named: DiscoveredApp[] = [];
  for (const app of apps) {
    const segments = app.path.split("/");
    let name = toId(segments[segments.length - 1]!);
    if (named.some((n) => n.name === name)) name = toId(segments.slice(-2).join("-"));
    while (named.some((n) => n.name === name)) name = `${name}-2`;
    named.push({ ...app, name });
  }
  return named;
}

// ─── journals at both levels ──────────────────────────────────────────────────

/** An app-level command refuses while the app or its project root has an unfinished operation. */
export async function assertQuiet(appRoot: string): Promise<void> {
  await assertNoJournal(appRoot);
  const ws = findWorkspaceRoot(appRoot);
  if (ws && ws !== appRoot) await assertNoJournal(ws, toPosix(relative(appRoot, ws)) || ".");
}

/** A project-level command refuses while the root or any app has an unfinished operation. */
export async function assertWorkspaceQuiet(root: string, apps: { path: string }[]): Promise<void> {
  await assertNoJournal(root);
  for (const app of apps) await assertNoJournal(join(root, app.path), app.path);
}

/** Restore every interrupted operation reachable from `cwd`: its app, the project root, and every app in the project. */
export async function recoverAll(cwd: string): Promise<{ root: string; restored: string[] }[]> {
  const roots = new Set<string>();
  const appRoot = findUp(cwd, [PROFILE_FILE]);
  if (appRoot) roots.add(appRoot);
  const ws = findWorkspaceRoot(cwd);
  if (ws) {
    roots.add(ws);
    const manifest = await readProjectManifest(ws).catch(() => undefined);
    for (const app of Object.values(manifest?.apps ?? {})) roots.add(join(ws, app.path));
  }
  if (!roots.size) roots.add(cwd);
  const results: { root: string; restored: string[] }[] = [];
  for (const root of roots) {
    const restored = await recover(root);
    if (restored) results.push({ root, restored });
  }
  return results;
}

// ─── targets ──────────────────────────────────────────────────────────────────

/**
 * The project root when `cwd` is at the project level (the root itself, or a
 * directory in it that is not inside an app), otherwise undefined.
 */
export function projectLevel(cwd: string): string | undefined {
  const ws = findWorkspaceRoot(cwd);
  if (!ws) return undefined;
  const app = findUp(cwd, [PROFILE_FILE]);
  return !app || app === ws || !inside(ws, app) ? ws : undefined;
}

export interface Target {
  appRoot: string;
  /** Present when the app is listed in an enclosing project's manifest. */
  workspace?: { root: string; manifest: ProjectManifest; app: string };
}

/**
 * Resolve `--target <app name | path>`. A name is looked up in the enclosing
 * project.json; a path is resolved against the working directory, then the
 * project root. Without a target, the app is the nearest directory with a profile.
 */
export async function resolveTarget(cwd: string, target?: string): Promise<Target> {
  const ws = findWorkspaceRoot(cwd);
  const manifest = ws ? await readProjectManifest(ws) : undefined;
  let appRoot: string;
  if (!target) {
    if (ws && manifest && projectLevel(cwd) === ws) {
      throw new KitError("This is a project root: choose an app with --target", [
        `apps: ${Object.entries(manifest.apps).map(([n, a]) => `${n} (${a.path})`).join(", ")}`,
      ]);
    }
    appRoot = findUp(cwd, [PROFILE_FILE]) ?? cwd;
  } else if (ws && manifest?.apps[target]) appRoot = join(ws, manifest.apps[target]!.path);
  else {
    const candidates = [resolve(cwd, target), ...(ws ? [resolve(ws, target)] : [])];
    const found = candidates.find((path) => existsSync(path));
    if (!found) {
      throw new KitError(`No app "${target}"`, [
        manifest ? `apps in ${PROJECT_FILE}: ${Object.entries(manifest.apps).map(([n, a]) => `${n} (${a.path})`).join(", ")}` : "pass an app directory, or an app name listed in .cloudstech/project.json",
      ]);
    }
    appRoot = found;
  }
  if (!ws || !manifest || !inside(ws, appRoot)) return { appRoot };
  const app = Object.entries(manifest.apps).find(([, a]) => resolve(ws, a.path) === resolve(appRoot))?.[0];
  return app ? { appRoot, workspace: { root: ws, manifest, app } } : { appRoot };
}

// ─── project lock ─────────────────────────────────────────────────────────────

export async function deriveProjectLock(root: string, manifest: ProjectManifest, previous: ProjectLock | undefined, open?: OpenCatalog): Promise<ProjectLock> {
  const now = new Date().toISOString();
  const apps: ProjectLock["apps"] = {};
  const contracts: ProjectLock["contracts"] = {};
  for (const [name, app] of Object.entries(manifest.apps).sort(([a], [b]) => a.localeCompare(b))) {
    const lock = await readLock(join(root, app.path));
    apps[name] = {
      path: app.path,
      framework: app.framework,
      starter: lock.starter ? { id: lock.starter.id, version: lock.starter.version, sha256: lock.starter.sha256 } : null,
      lock: `${app.path}/${LOCK_FILE}`,
    };
    if (!open) continue;
    for (const [moduleId, module] of Object.entries(lock.modules)) {
      const contract = open.catalog.capabilities.find((c) => c.id === module.capability)?.contract;
      if (!contract) continue;
      const entry = (contracts[contract] ??= { provider: null, consumers: [], implementations: {} });
      entry.implementations[name] = `${moduleId}@${module.version}`;
      if (app.role === "backend" && entry.provider === null) entry.provider = name;
      else entry.consumers.push(name);
    }
  }
  return projectLock.parse({
    schema: "cloudstech.project-lock/v1",
    toolkit: toolkitVersion,
    catalog: open
      ? { source: open.source.startsWith("git+") ? open.source : "directory", sha256: sha256(stableJson(open.catalog)) }
      : (previous?.catalog ?? null),
    blueprint: previous?.blueprint ?? null,
    apps,
    presets: previous?.presets ?? { ci: null, infra: null },
    contracts: open ? contracts : (previous?.contracts ?? {}),
    files: previous?.files ?? [],
    pending: previous?.pending ?? [],
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  });
}

/** What differs between a recorded and a derived lock (apps and contracts; timestamps and catalog are ignored). */
export function lockDrift(recorded: ProjectLock, derived: ProjectLock): string[] {
  const drift: string[] = [];
  for (const key of ["apps", "contracts"] as const) {
    if (stableJson(recorded[key]) !== stableJson(derived[key])) drift.push(key);
  }
  return drift;
}

/**
 * Rewrite the project lock inside `journal` when it is missing or out of date. A toolkit-written
 * `contracts/contracts.json` follows the lock, unless the team edited it (doctor then warns).
 */
export async function refreshProjectLock(journal: Journal, root: string, open?: OpenCatalog): Promise<boolean> {
  const manifest = await readProjectManifest(root);
  const previous = await readProjectLock(root);
  const derived = await deriveProjectLock(root, manifest, previous, open);
  let contractsChanged = false;
  const record = derived.files.find((f) => f.path === CONTRACTS_FILE && f.ownership === "generated");
  if (record && open) {
    const content = contractsFileContent(derived.contracts);
    const current = await fileHash(join(root, CONTRACTS_FILE));
    if (current === record.sha256 && sha256(content) !== record.sha256) {
      await journal.write(join(root, CONTRACTS_FILE), content);
      derived.files = derived.files.map((f) => (f === record ? { ...f, sha256: sha256(content) } : f));
      contractsChanged = true;
    }
  }
  if (previous && !contractsChanged && !lockDrift(previous, derived).length) return false;
  await journal.write(join(root, PROJECT_LOCK_FILE), stableJson(derived));
  return true;
}

// ─── project init / sync ──────────────────────────────────────────────────────

export async function initProject(input: {
  root: string;
  name?: string;
  /** Explicit `name=path` selections; when given, nothing is discovered. */
  apps: string[];
  force: boolean;
  open?: OpenCatalog;
  log: Log;
}): Promise<ProjectManifest> {
  const { root, log } = input;
  if (existsSync(join(root, PROJECT_FILE)) && !input.force) throw new KitError(`${PROJECT_FILE} already exists (use --force to replace it)`);
  if (existsSync(join(root, PROFILE_FILE))) {
    throw new KitError(`${root} is itself an app (it has ${PROFILE_FILE})`, [
      "A project root holds apps in subdirectories. A single-app repository does not need project.json.",
    ]);
  }

  let apps: DiscoveredApp[];
  if (input.apps.length) {
    apps = [];
    for (const spec of input.apps) {
      const eq = spec.indexOf("=");
      if (eq < 1) throw new KitError(`--app expects name=path, got "${spec}"`);
      const [name, path] = [spec.slice(0, eq), spec.slice(eq + 1)];
      const dir = resolve(root, path);
      if (!inside(root, dir) || dir === resolve(root)) throw new KitError(`--app ${spec}: the path must be a directory below the project root`);
      if (!existsSync(dir)) throw new KitError(`--app ${spec}: ${path} does not exist`);
      const app = await detectApp(root, dir);
      if (!app) throw new KitError(`--app ${spec}: no supported framework found in ${path}`, ["Supported: NestJS, Express, Next.js, React, Flutter, React Native (from package.json or pubspec.yaml)."]);
      apps.push({ ...app, name: toId(name) });
    }
  } else {
    apps = await discoverApps(root);
    if (!apps.length) throw new KitError("No apps found below this directory", ["Name them explicitly: --app api=apps/api --app web=apps/web …"]);
  }
  await assertWorkspaceQuiet(root, apps);

  const capabilities = new Set<string>();
  for (const app of apps) for (const module of Object.values((await readLock(join(root, app.path))).modules)) capabilities.add(module.capability);

  const manifest = projectManifest.parse({
    schema: "cloudstech.project/v1",
    name: toId(input.name ?? basename(resolve(root))),
    blueprint: null,
    apps: Object.fromEntries(apps.map((a) => [a.name, { role: a.role, path: a.path, framework: a.framework }])),
    capabilities: [...capabilities].sort(),
    connections: [],
    presets: { ci: null, infra: null },
  });
  const journal = await Journal.begin(root, "project init");
  try {
    await journal.write(join(root, PROJECT_FILE), stableJson(manifest));
    const previous = input.force ? await readProjectLock(root).catch(() => undefined) : undefined;
    await journal.write(join(root, PROJECT_LOCK_FILE), stableJson(await deriveProjectLock(root, manifest, previous, input.open)));
    await journal.commit();
  } catch (error) {
    await journal.rollback();
    throw error;
  }

  log(`Wrote ${PROJECT_FILE} and ${PROJECT_LOCK_FILE}`);
  log(`${input.apps.length ? "Apps (as given)" : "Discovered — review project.json before relying on it"}:`);
  for (const app of apps) log(`  • ${app.name.padEnd(12)} ${app.path.padEnd(20)} ${app.framework} → role ${app.role}${app.hasProfile ? "" : "  (no profile yet)"}`);
  if (capabilities.size) log(`Capabilities already installed: ${[...capabilities].sort().join(", ")}`);
  const missing = apps.filter((a) => !a.hasProfile);
  if (missing.length) {
    log("Before installing into these apps, create their profiles. Tenancy is never inferred:");
    for (const app of missing) log(`  clouds-kit profile init --cwd ${app.path} --set tenancy.mode=single|organization`);
  }
  log("connections are empty: record which apps call which in project.json (team-owned).");
  return manifest;
}

/** Re-derive the project lock from project.json and the app locks (after hand edits or app-level changes). */
export async function syncProject(root: string, open: OpenCatalog | undefined, log: Log): Promise<boolean> {
  const manifest = await readProjectManifest(root);
  await assertWorkspaceQuiet(root, Object.values(manifest.apps));
  const journal = await Journal.begin(root, "project sync");
  try {
    const changed = await refreshProjectLock(journal, root, open);
    await journal.commit();
    log(changed ? `Updated ${PROJECT_LOCK_FILE}` : `${PROJECT_LOCK_FILE} is up to date`);
    return changed;
  } catch (error) {
    await journal.rollback();
    throw error;
  }
}

// ─── project doctor ───────────────────────────────────────────────────────────

export interface ProjectDoctorResult {
  findings: Finding[];
  apps: Record<string, { findings: Finding[]; verificationPassed?: boolean }>;
}

/** Reconcile project.json, project.lock.json and every app; with `verify`, run each app's verification. */
export async function projectDoctor(input: { root: string; open?: OpenCatalog; verify: boolean; log: Log }): Promise<ProjectDoctorResult> {
  const { root } = input;
  const findings: Finding[] = [];
  const add = (level: Finding["level"], message: string) => findings.push({ level, message });
  const result: ProjectDoctorResult = { findings, apps: {} };

  if (existsSync(join(root, JOURNAL_FILE))) {
    await assertNoJournal(root).catch((error: KitError) => add("error", `${error.message} ${error.details.join(" ")}`));
  }
  let manifest: ProjectManifest;
  try {
    manifest = await readProjectManifest(root);
  } catch (error) {
    add("error", (error as Error).message);
    return result;
  }
  add("ok", `project ${manifest.name}: ${Object.entries(manifest.apps).map(([n, a]) => `${n} (${a.framework})`).join(", ")}`);
  for (const [kind, ref] of Object.entries(manifest.presets)) {
    if (ref) add("warn", `project.json records ${kind} preset ${ref}; presets are not implemented in toolkit ${toolkitVersion}`);
  }

  for (const [name, app] of Object.entries(manifest.apps)) {
    const appRoot = join(root, app.path);
    if (!existsSync(appRoot)) {
      add("error", `${name}: ${app.path} does not exist`);
      continue;
    }
    const detected = await inspectProject(appRoot).then((i) => primaryFramework(i.frameworks)).catch(() => undefined);
    if (detected !== app.framework) add("error", `${name}: project.json says ${app.framework}; ${app.path} looks like ${detected ?? "no supported framework"}`);
    if (!existsSync(join(appRoot, PROFILE_FILE))) {
      add("warn", `${name}: no profile yet — run \`clouds-kit profile init --cwd ${app.path} --set tenancy.mode=…\` before installing`);
      continue;
    }
    const app_ = await doctor({ root: appRoot, open: input.open, verify: input.verify, log: input.log });
    result.apps[name] = { findings: app_.findings, verificationPassed: app_.verification?.passed };
    for (const f of app_.findings) add(f.level, `[${name}] ${f.message}`);
  }

  let lock: ProjectLock | undefined;
  try {
    lock = await readProjectLock(root);
    if (!lock) add("warn", `no ${PROJECT_LOCK_FILE} — run \`clouds-kit project sync\``);
  } catch (error) {
    add("error", (error as Error).message);
  }
  if (lock) {
    const derived = await deriveProjectLock(root, manifest, lock, input.open).catch((error: Error) => {
      add("error", `cannot read app locks: ${error.message}`);
      return undefined;
    });
    if (derived) {
      const drift = lockDrift(lock, input.open ? derived : { ...derived, contracts: lock.contracts });
      if (drift.length) add("warn", `${PROJECT_LOCK_FILE} is out of date (${drift.join(", ")}) — run \`clouds-kit project sync\``);
      else add("ok", `${PROJECT_LOCK_FILE} matches project.json and every app lock`);
      for (const [contract, entry] of Object.entries(derived.contracts)) {
        if (!entry.provider && entry.consumers.length) {
          add("warn", `${contract}: consumed by ${entry.consumers.join(", ")}, but no backend app in this project provides it (fine if an external API does)`);
        }
      }
    }
    for (const step of lock.pending) add("warn", `pending${step.app ? ` in ${step.app}` : ""}: ${step.step} — ${step.reason} (run \`clouds-kit project install\`)`);

    // Blueprint provenance and project-level files (ADR-0005: examples are app-owned and never drift).
    const recorded = lock.blueprint ? `${lock.blueprint.id}@${lock.blueprint.version}` : null;
    if (manifest.blueprint || recorded) {
      if (manifest.blueprint === recorded) add("ok", `created from blueprint ${recorded}`);
      else add("warn", `project.json records blueprint ${manifest.blueprint ?? "none"}, the lock ${recorded ?? "none"}`);
    }
    for (const file of lock.files.filter((f) => f.ownership === "generated")) {
      const current = await fileHash(join(root, file.path));
      if (current === undefined) add("warn", `${file.path} (generated) is missing — \`clouds-kit project sync\` does not recreate it; restore it from version control`);
      else if (current !== file.sha256) add("warn", `${file.path} was edited; the toolkit will no longer update it`);
    }
    if (derived && lock.files.some((f) => f.path === CONTRACTS_FILE) && input.open && existsSync(join(root, CONTRACTS_FILE))) {
      const expected = contractsFileContent(derived.contracts);
      if ((await fileHash(join(root, CONTRACTS_FILE))) !== sha256(expected)) add("warn", `${CONTRACTS_FILE} does not match the app locks — run \`clouds-kit project sync\``);
      else add("ok", `${CONTRACTS_FILE} matches the app locks`);
    }
    // Cross-app verification: provider and consumers pin modules of the same contract major.
    if (input.verify && derived && Object.keys(derived.contracts).length) {
      if (!input.open) add("warn", "contract-compatibility skipped: no catalog to read module contracts from");
      else for (const f of await checkContractCompatibility(input.open, derived.contracts)) add(f.level, `contract-compatibility: ${f.message}`);
    }
  }
  for (const capability of manifest.capabilities) {
    const installed = await Promise.all(
      Object.values(manifest.apps).map(async (a) => Object.values((await readLock(join(root, a.path)).catch(() => undefined))?.modules ?? {}).some((m) => m.capability === capability))
    );
    if (!installed.some(Boolean)) add("warn", `project.json lists capability ${capability}, which no app has installed`);
  }
  return result;
}

