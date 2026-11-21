import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import { packageEntry, type OpenCatalog, type ResolvedModule } from "./catalog";
import {
  Journal,
  LOCK_FILE,
  fileHash,
  inspectProject,
  readLock,
  readProfile,
  writeLock,
  type PackageJson,
  type ProjectInfo,
} from "./project";
import type { LockFile, ModuleLock, ModuleManifest, Ownership, ProjectProfile } from "./schema";
import { evaluateCondition, render } from "./template";
import { KitError, getPath, resolveInside, sha256, toPosix } from "./util";

const execFileAsync = promisify(execFile);

export type FileAction =
  | "create" // new file
  | "update" // unedited generated file, new content
  | "unchanged" // already identical
  | "adopt" // pre-existing identical file, now recorded
  | "restore" // recorded generated file that was deleted
  | "conflict" // edited (or foreign) file; new content written beside it as .kit-new
  | "keep-edited" // edited generated file during a same-version repair; left as is
  | "keep-scaffold" // project-owned scaffold, never touched after creation
  | "remove" // dropped by the new version, unedited
  | "keep-removed"; // dropped by the new version, but edited — left in place

export interface FilePlan {
  path: string;
  ownership: Ownership;
  action: FileAction;
  content?: string;
  sha256: string;
  note?: string;
}

export interface InstallPlan {
  kind: "add" | "upgrade" | "repair";
  module: ModuleManifest;
  artifactPath: string;
  artifactSha256: string;
  fromVersion?: string;
  options: Record<string, string>;
  files: FilePlan[];
  migrations: { id: string; path: string; content?: string; action: "create" | "exists" | "skip"; note?: string }[];
  packages: { name: string; version: string; file: string; sha256: string; source: string; action: "vendor" | "unchanged" }[];
  dependencies: { name: string; range: string; dev: boolean; action: "add" | "present" }[];
  patches: { kind: string; target: string; symbol: string; action: "apply" | "present" | "manual"; content?: string; note?: string }[];
  env: { name: string; action: "add" | "present"; description: string; secret: boolean }[];
  blockers: string[];
  warnings: string[];
  nextSteps: string[];
  /** True when applying the plan would change nothing on disk. */
  noop: boolean;
}

function checkCompatibility(manifest: ModuleManifest, info: ProjectInfo, profile: ProjectProfile, lock: LockFile): string[] {
  const blockers: string[] = [];
  const found = info.frameworks[manifest.framework.id];
  if (!found) {
    blockers.push(`requires ${manifest.framework.id} ${manifest.framework.range}, which this project does not use`);
  } else if (found !== "unknown" && !semver.satisfies(found, manifest.framework.range)) {
    blockers.push(`requires ${manifest.framework.id} ${manifest.framework.range}; found ${found}`);
  }
  const deps = { ...info.packageJson?.devDependencies, ...info.packageJson?.dependencies };
  for (const [name, range] of Object.entries(manifest.requires.packages)) {
    const have = deps[name];
    const min = have ? semver.minVersion(have)?.version : undefined;
    if (!have) blockers.push(`requires package ${name} ${range}, which is not installed`);
    else if (min && !semver.satisfies(min, range)) blockers.push(`requires ${name} ${range}; found ${have}`);
  }
  const pub = { ...info.pubspec?.dev_dependencies, ...info.pubspec?.dependencies };
  for (const [name, range] of Object.entries(manifest.requires.pubspec)) {
    const have = pub[name];
    if (have === undefined) {
      blockers.push(`requires Dart package ${name}, which is not in pubspec.yaml`);
      continue;
    }
    const min = typeof have === "string" ? semver.minVersion(have)?.version : undefined;
    if (range !== "any" && min && !semver.satisfies(min, range)) blockers.push(`requires ${name} ${range}; found ${have}`);
  }
  if (manifest.runtime.dart && info.pubspec) {
    const min = semver.minVersion(info.pubspec.environment?.sdk ?? "")?.version;
    if (!min || !semver.satisfies(min, manifest.runtime.dart)) {
      blockers.push(`requires Dart ${manifest.runtime.dart}; pubspec environment.sdk is ${info.pubspec.environment?.sdk ?? "unset"}`);
    }
  }
  for (const [id, range] of Object.entries(manifest.requires.modules)) {
    const installed = lock.modules[id];
    if (!installed) blockers.push(`requires toolkit module ${id} ${range}`);
    else if (!semver.satisfies(installed.version, range)) blockers.push(`requires ${id} ${range}; installed ${installed.version}`);
  }
  for (const path of manifest.requires.profile) {
    const value = getPath(profile, path);
    if (value === undefined || value === null || value === "") blockers.push(`profile must set ${path}`);
  }
  for (const id of manifest.conflicts) {
    if (lock.modules[id]) blockers.push(`conflicts with installed module ${id}`);
  }
  return blockers;
}

function resolveOptions(
  manifest: ModuleManifest,
  profile: ProjectProfile,
  previous: Record<string, string> | undefined,
  overrides: Record<string, string>
): { options: Record<string, string>; blockers: string[] } {
  const options: Record<string, string> = {};
  const blockers: string[] = [];
  const known = new Set(manifest.options.map((option) => option.key));
  for (const key of Object.keys(overrides)) if (!known.has(key)) blockers.push(`unknown option ${key}`);
  for (const option of manifest.options) {
    let value = overrides[option.key] ?? previous?.[option.key];
    if (value === undefined && option.default !== undefined) {
      if (option.default.startsWith("profile:")) {
        // "profile:<path>|<fallback>" reads the profile, falling back to a literal.
        const [path, fallback] = option.default.slice("profile:".length).split("|") as [string, string?];
        const fromProfile = getPath(profile, path);
        value = typeof fromProfile === "string" && fromProfile ? fromProfile : fallback;
      } else value = option.default;
    }
    if (value === undefined) {
      blockers.push(`option ${option.key} is required (${option.description}); pass --set ${option.key}=…`);
      continue;
    }
    if (option.pattern && !new RegExp(`^(?:${option.pattern})$`).test(value)) {
      blockers.push(`option ${option.key}=${value} does not match ${option.pattern}`);
      continue;
    }
    options[option.key] = value;
  }
  return { options, blockers };
}

async function nextMigrationName(dir: string, name: string, ext: string, reserved: number): Promise<string> {
  const numbers = existsSync(dir)
    ? (await readdir(dir)).map((file) => file.match(/^(\d+)_/)?.[1]).filter((n): n is string => !!n)
    : [];
  const width = Math.max(3, ...numbers.map((n) => n.length));
  const next = Math.max(0, ...numbers.map(Number)) + 1 + reserved;
  return `${String(next).padStart(width, "0")}_${name}.${ext}`;
}

function nestModuleImportPatch(source: string, symbol: string, from: string): string | undefined {
  if (new RegExp(`import\\s*\\{[^}]*\\b${symbol}\\b[^}]*\\}\\s*from`).test(source)) return source;
  const moduleAt = source.search(/@Module\(\s*\{/);
  if (moduleAt < 0) return undefined;
  // Match the file's dominant quote style.
  const quote = (source.match(/from '/g)?.length ?? 0) > (source.match(/from "/g)?.length ?? 0) ? "'" : '"';
  const importLine = `import { ${symbol} } from ${quote}${from}${quote};\n`;
  const imports = [...source.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm)];
  const last = imports.at(-1);
  const insertAt = last ? last.index! + last[0].length + 1 : 0;
  let next = source.slice(0, insertAt) + importLine + source.slice(insertAt);
  const offset = importLine.length;
  const decoratorStart = moduleAt + offset;
  const openBrace = next.indexOf("{", decoratorStart);
  // Only look inside this decorator: stop at the class it decorates.
  const classAt = next.indexOf("class ", openBrace);
  const importsKey = /imports\s*:\s*\[/.exec(next.slice(openBrace, classAt > 0 ? classAt : undefined));
  if (importsKey) {
    const bracket = openBrace + importsKey.index + importsKey[0].length;
    const rest = next.slice(bracket);
    const multiline = /^[ \t]*\n/.test(rest);
    const indent = multiline ? (rest.match(/^[ \t]*\n([ \t]*)/)?.[1] ?? "    ") : "";
    const insertion = multiline ? `\n${indent}${symbol},` : /^\s*\]/.test(rest) ? symbol : `${symbol}, `;
    next = next.slice(0, bracket) + insertion + rest;
  } else {
    next = next.slice(0, openBrace + 1) + `\n  imports: [${symbol}],` + next.slice(openBrace + 1);
  }
  return next;
}

function dependencyConflict(existing: string, wanted: string): boolean {
  if (existing.startsWith("file:") || existing.startsWith("link:") || existing.startsWith("workspace:")) return false;
  try {
    return !semver.intersects(existing, wanted);
  } catch {
    return false;
  }
}

export async function planInstall(input: {
  root: string;
  open: OpenCatalog;
  resolved: ResolvedModule;
  kind: "add" | "upgrade";
  overrides: Record<string, string>;
}): Promise<InstallPlan> {
  const { root, open, resolved } = input;
  const { manifest } = resolved;
  const [info, profile, lock] = await Promise.all([inspectProject(root), readProfile(root), readLock(root)]);
  const previous: ModuleLock | undefined = lock.modules[manifest.id];

  const plan: InstallPlan = {
    kind: input.kind,
    module: manifest,
    artifactPath: resolved.entry.artifact,
    artifactSha256: resolved.entry.sha256,
    fromVersion: previous?.version,
    options: {},
    files: [],
    migrations: [],
    packages: [],
    dependencies: [],
    patches: [],
    env: [],
    blockers: [],
    warnings: [],
    nextSteps: [...manifest.nextSteps],
    noop: false,
  };

  if (input.kind === "add" && previous && previous.version !== manifest.version) {
    plan.blockers.push(
      `${manifest.id} ${previous.version} is already installed; use \`clouds-kit kit upgrade ${manifest.id}\``
    );
    return plan;
  }
  if (input.kind === "add" && previous) plan.kind = "repair";
  if (input.kind === "upgrade") {
    if (!previous) {
      plan.blockers.push(`${manifest.id} is not installed; use \`clouds-kit kit add ${manifest.id}\``);
      return plan;
    }
    if (!semver.gt(manifest.version, previous.version)) {
      plan.blockers.push(`${manifest.id} ${previous.version} is already at or above ${manifest.version}`);
      return plan;
    }
    if (!manifest.upgrades.some((path) => semver.satisfies(previous.version, path.from))) {
      plan.blockers.push(`${manifest.id} ${manifest.version} declares no upgrade path from ${previous.version}`);
      return plan;
    }
    plan.warnings.push(...manifest.upgrades.filter((p) => semver.satisfies(previous.version, p.from)).map((p) => `upgrade note: ${p.notes}`));
  }

  plan.blockers.push(...checkCompatibility(manifest, info, profile, lock));
  const resolvedOptions = resolveOptions(manifest, profile, previous?.options, input.overrides);
  plan.options = resolvedOptions.options;
  plan.blockers.push(...resolvedOptions.blockers);

  const flutterLib = profile.paths.flutterLib.replace(/^lib\/?/, "");
  const context = {
    profile,
    options: plan.options,
    module: { id: manifest.id, version: manifest.version },
    derived: {
      // Dart package import prefix for files generated under paths.flutterLib.
      flutterImport: profile.flutter ? `package:${profile.flutter.package}${flutterLib ? "/" + flutterLib : ""}` : "",
    },
  };
  for (const assertion of manifest.assertions) {
    if ((!assertion.when || evaluateCondition(assertion.when, context)) && !evaluateCondition(assertion.check, context)) {
      plan.blockers.push(assertion.message);
    }
  }
  const conditional = Object.assign(
    {},
    ...manifest.conditionalDependencies.filter((c) => evaluateCondition(c.when, context)).map((c) => c.dependencies)
  ) as Record<string, string>;
  const declaredDeps = { ...info.packageJson?.devDependencies, ...info.packageJson?.dependencies };
  for (const [name, range] of Object.entries({ ...manifest.dependencies, ...conditional, ...manifest.devDependencies })) {
    const existing = declaredDeps[name];
    if (existing && dependencyConflict(existing, range)) plan.blockers.push(`dependency ${name}: project has ${existing}, module needs ${range}`);
  }
  if (plan.blockers.length) return plan;

  const target = (template: string) => resolveInside(root, render(template, context, "path"), info.boundary);
  const rel = (absolute: string) => toPosix(relative(root, absolute));

  // Files: three-way decision between the recorded base, the file on disk, and the new render.
  const recorded = new Map((previous?.files ?? []).map((file) => [file.path, file]));
  const planned = new Set<string>();
  for (const file of manifest.files) {
    if (file.when && !evaluateCondition(file.when, context)) continue;
    const source = resolved.artifact.files[file.source];
    if (source === undefined) throw new KitError(`Artifact is missing ${file.source}`);
    const content = render(source, context, `${manifest.id}/${file.source}`);
    const absolute = target(file.target);
    const path = rel(absolute);
    planned.add(path);
    const next = sha256(content);
    const current = await fileHash(absolute);
    const base = recorded.get(path);
    const entry = (action: FileAction, note?: string): FilePlan => ({
      path,
      ownership: file.ownership,
      action,
      content: ["create", "update", "restore", "conflict"].includes(action) ? content : undefined,
      sha256: action === "keep-scaffold" && base ? base.sha256 : next,
      note,
    });
    if (!base) {
      if (current === undefined) plan.files.push(entry("create"));
      else if (current === next) plan.files.push(entry("adopt"));
      else if (plan.kind === "upgrade") plan.files.push(entry("conflict", "a different file already exists at this path"));
      // On a fresh install a foreign file is a blocker, not a conflict: generated
      // siblings would silently import code the toolkit never wrote.
      else plan.blockers.push(`${path} already exists and was not written by the toolkit; choose another location (see the module options)`);
      continue;
    }
    if (file.ownership === "scaffold") {
      plan.files.push(entry("keep-scaffold", current === undefined ? "deleted by the project; not recreated" : undefined));
      continue;
    }
    if (current === undefined) plan.files.push(entry("restore", "generated file was missing"));
    else if (current === next) plan.files.push(entry("unchanged"));
    else if (current === base.sha256) plan.files.push(entry("update"));
    else if (plan.kind === "repair") plan.files.push({ ...entry("keep-edited", "edited since installation; left as is"), sha256: base.sha256 });
    else plan.files.push(entry("conflict", "edited since installation"));
  }
  for (const [path, base] of recorded) {
    if (planned.has(path) || base.ownership !== "generated") continue;
    const current = await fileHash(join(root, path));
    if (current === undefined) continue;
    plan.files.push({
      path,
      ownership: "generated",
      action: current === base.sha256 ? "remove" : "keep-removed",
      sha256: base.sha256,
      note: current === base.sha256 ? "no longer part of this module" : "no longer part of this module, but edited; left in place",
    });
  }

  // Migrations: immutable once written; only new migration ids are generated.
  const engine = profile.persistence.engine;
  const applicable = manifest.migrations.filter((m) => m.engine === engine);
  if (manifest.migrations.length && (engine === "memory" || engine === "none")) {
    plan.warnings.push(`profile persistence is "${engine}": no migration generated; documents are not durable`);
  }
  let reserved = 0;
  for (const migration of applicable) {
    const done = previous?.migrations.find((m) => m.id === migration.id);
    if (done) {
      plan.migrations.push({ id: migration.id, path: done.path, action: "exists" });
      continue;
    }
    const dir = target(migration.dir);
    const file = await nextMigrationName(dir, migration.name, migration.engine === "kysely" ? "ts" : "sql", reserved++);
    const content = render(resolved.artifact.files[migration.source] ?? "", context, `${manifest.id}/${migration.source}`);
    plan.migrations.push({ id: migration.id, path: rel(join(dir, file)), content, action: "create" });
  }
  if (plan.migrations.some((m) => m.action === "create") && profile.persistence.afterMigration) {
    plan.nextSteps.unshift(`Apply the migration, then run: ${profile.persistence.afterMigration}`);
  }

  // Runtime packages and dependencies.
  const pkg = info.packageJson;
  const deps = { ...pkg?.devDependencies, ...pkg?.dependencies };
  for (const wanted of manifest.packages) {
    const entry = packageEntry(open, wanted.name, wanted.version);
    const file = `.cloudstech/vendor/${basename(entry.artifact)}`;
    const spec = `file:${file}`;
    const vendored = await fileHash(join(root, file));
    plan.packages.push({
      name: wanted.name,
      version: wanted.version,
      file,
      sha256: entry.sha256,
      source: join(open.root, entry.artifact),
      action: vendored === entry.sha256 && deps[wanted.name] === spec ? "unchanged" : "vendor",
    });
  }
  for (const [dev, list] of [[false, { ...manifest.dependencies, ...conditional }], [true, manifest.devDependencies]] as const) {
    for (const [name, range] of Object.entries(list)) {
      const existing = deps[name];
      plan.dependencies.push({ name, range, dev, action: existing ? "present" : "add" });
    }
  }
  if ((manifest.packages.length || Object.keys(manifest.dependencies).length) && !pkg) {
    plan.blockers.push("module adds npm dependencies but the project has no package.json");
  }

  // Patches.
  for (const patch of manifest.patches) {
    const absolute = target(patch.target);
    const targetRel = rel(absolute);
    if (!existsSync(absolute)) {
      plan.patches.push({ ...patch, target: targetRel, action: "manual", note: `${targetRel} not found; register ${patch.symbol} manually` });
      continue;
    }
    const source = await readFile(absolute, "utf8");
    const from = render(patch.from, context, "patch");
    const next = nestModuleImportPatch(source, patch.symbol, from);
    if (next === undefined) plan.patches.push({ ...patch, target: targetRel, action: "manual", note: `no @Module() in ${targetRel}; register ${patch.symbol} manually` });
    else if (next === source) plan.patches.push({ ...patch, target: targetRel, action: "present" });
    else plan.patches.push({ ...patch, target: targetRel, action: "apply", content: next });
  }
  for (const patch of plan.patches.filter((p) => p.action === "manual")) plan.nextSteps.unshift(patch.note!);

  // Environment documentation.
  const envExample = existsSync(join(root, ".env.example")) ? await readFile(join(root, ".env.example"), "utf8") : "";
  for (const variable of manifest.env) {
    const name = render(variable.name, context, "env name");
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new KitError(`Invalid environment variable name: ${name}`);
    const present = new RegExp(`^${name}=`, "m").test(envExample);
    plan.env.push({ name, description: variable.description, secret: variable.secret, action: present ? "present" : "add" });
  }

  for (const file of plan.files.filter((f) => f.action === "conflict")) {
    plan.warnings.push(`${file.path}: ${file.note}; new version written to ${file.path}.kit-new for review`);
  }
  plan.noop =
    plan.files.every((f) => ["unchanged", "keep-scaffold", "keep-removed", "keep-edited"].includes(f.action)) &&
    plan.migrations.every((m) => m.action !== "create") &&
    plan.packages.every((p) => p.action === "unchanged") &&
    plan.dependencies.every((d) => d.action === "present") &&
    plan.patches.every((p) => p.action !== "apply") &&
    plan.env.every((e) => e.action === "present") &&
    previous?.version === manifest.version;
  return plan;
}

function sortKeys(record: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}

export async function applyInstall(input: {
  root: string;
  plan: InstallPlan;
  install: boolean;
  log: (line: string) => void;
  /** Where the journal lives. Defaults to the app; a project-root journal covers every app (ADR-0006). */
  journalRoot?: string;
  /** Runs inside the transaction after the app lock is written, e.g. to refresh the project lock. */
  beforeCommit?: (journal: Journal) => Promise<void>;
  /** False for blueprint staging, which is a scratch build and never the injected failure point. */
  failpoints?: boolean;
}): Promise<void> {
  const { root, plan, log } = input;
  if (plan.blockers.length) throw new KitError(`Cannot install ${plan.module.id}`, plan.blockers);
  const journal = await Journal.begin(input.journalRoot ?? root, `kit ${plan.kind} ${plan.module.id}@${plan.module.version}`, {
    failpoints: input.failpoints,
  });
  try {
    for (const file of plan.files) {
      const absolute = join(root, file.path);
      if (["create", "update", "restore"].includes(file.action)) await journal.write(absolute, file.content!);
      else if (file.action === "conflict") await journal.write(`${absolute}.kit-new`, file.content!);
      else if (file.action === "remove") await journal.remove(absolute);
    }
    for (const migration of plan.migrations) {
      if (migration.action === "create") await journal.write(join(root, migration.path), migration.content!);
    }

    const pkgPath = join(root, "package.json");
    let packageChanged = false;
    if (existsSync(pkgPath) && (plan.packages.some((p) => p.action === "vendor") || plan.dependencies.some((d) => d.action === "add"))) {
      const raw = await readFile(pkgPath, "utf8");
      const pkg = JSON.parse(raw) as PackageJson & Record<string, unknown>;
      const indent = raw.match(/^\{\n([ \t]+)"/)?.[1] ?? "  ";
      const previous = (await readLock(root)).modules[plan.module.id];
      for (const vendored of plan.packages.filter((p) => p.action === "vendor")) {
        await journal.copy(vendored.source, join(root, vendored.file));
        const old = previous?.packages.find((p) => p.name === vendored.name);
        if (old && old.file !== vendored.file) await journal.remove(join(root, old.file));
        pkg.dependencies = sortKeys({ ...pkg.dependencies, [vendored.name]: `file:${vendored.file}` });
      }
      for (const dep of plan.dependencies.filter((d) => d.action === "add")) {
        if (dep.dev) pkg.devDependencies = sortKeys({ ...pkg.devDependencies, [dep.name]: dep.range });
        else pkg.dependencies = sortKeys({ ...pkg.dependencies, [dep.name]: dep.range });
      }
      await journal.write(pkgPath, JSON.stringify(pkg, null, indent) + "\n");
      packageChanged = true;
    }

    for (const patch of plan.patches.filter((p) => p.action === "apply")) {
      await journal.write(join(root, patch.target), patch.content!);
    }

    const missingEnv = plan.env.filter((e) => e.action === "add");
    if (missingEnv.length) {
      const envPath = join(root, ".env.example");
      const current = existsSync(envPath) ? await readFile(envPath, "utf8") : "";
      const block = [
        `# ${plan.module.id} (${plan.module.version})`,
        ...missingEnv.flatMap((e) => [`# ${e.description}${e.secret ? " (secret: never commit a value)" : ""}`, `${e.name}=`]),
      ].join("\n");
      await journal.write(envPath, (current && !current.endsWith("\n") ? current + "\n" : current) + (current ? "\n" : "") + block + "\n");
    }

    const lock = await readLock(root);
    const now = new Date().toISOString();
    const previous = lock.modules[plan.module.id];
    lock.modules[plan.module.id] = {
      version: plan.module.version,
      capability: plan.module.capability,
      artifact: { path: plan.artifactPath, sha256: plan.artifactSha256 },
      packages: plan.packages.map(({ name, version, file, sha256: hash }) => ({ name, version, file, sha256: hash })),
      options: plan.options,
      files: plan.files
        .filter((f) => !["remove", "keep-removed"].includes(f.action))
        .map((f) => ({ path: f.path, sha256: f.sha256, ownership: f.ownership })),
      migrations: [
        ...(previous?.migrations ?? []),
        ...plan.migrations
          .filter((m) => m.action === "create")
          .map((m) => ({ id: m.id, path: m.path, sha256: sha256(m.content!) })),
      ],
      patches: plan.patches.filter((p) => p.action !== "manual").map(({ kind, target, symbol }) => ({ kind, target, symbol })),
      conflicts: plan.files.filter((f) => f.action === "conflict").map((f) => `${f.path}.kit-new`),
      verify: plan.module.verify,
      installedAt: previous?.installedAt ?? now,
      updatedAt: now,
    };
    await writeLock(journal, root, lock);
    if (input.beforeCommit) await input.beforeCommit(journal);

    const pm = (await inspectProject(root)).packageManager;
    if (packageChanged && input.install && pm) {
      log(`Installing dependencies with ${pm}…`);
      try {
        await execFileAsync(pm, ["install"], { cwd: root, timeout: 600_000, maxBuffer: 32 * 1024 * 1024 });
      } catch (error) {
        const e = error as { stderr?: string; stdout?: string; message: string };
        throw new KitError(`${pm} install failed`, (e.stderr || e.stdout || e.message).trim().split("\n").slice(-15));
      }
    }
    await journal.commit();
  } catch (error) {
    const restored = await journal.rollback();
    const reason = error instanceof KitError ? error : new KitError((error as Error).message);
    throw new KitError(`${reason.message} — rolled back ${restored.length} path(s); the project is unchanged`, reason.details);
  }
}

export function describePlan(plan: InstallPlan): string[] {
  const lines: string[] = [];
  const head =
    plan.kind === "upgrade"
      ? `Upgrade ${plan.module.id} ${plan.fromVersion} → ${plan.module.version}`
      : plan.kind === "repair"
        ? `${plan.module.id} ${plan.module.version} is already installed — checking it`
        : `Add ${plan.module.id} ${plan.module.version}`;
  lines.push(head);
  if (plan.blockers.length) {
    lines.push("", "Blocked:", ...plan.blockers.map((b) => `  ✗ ${b}`));
    return lines;
  }
  if (Object.keys(plan.options).length) {
    lines.push("", "Options:", ...Object.entries(plan.options).map(([k, v]) => `  ${k} = ${v}`));
  }
  lines.push("", "Files:");
  for (const file of plan.files) lines.push(`  ${file.action.padEnd(14)} ${file.path}${file.ownership === "scaffold" ? "  (project-owned)" : ""}${file.note ? `  — ${file.note}` : ""}`);
  if (plan.migrations.length) {
    lines.push("", "Migrations:", ...plan.migrations.map((m) => `  ${m.action.padEnd(14)} ${m.path}`));
  }
  if (plan.packages.length || plan.dependencies.length) {
    lines.push("", "Dependencies:");
    for (const p of plan.packages) lines.push(`  ${p.action.padEnd(14)} ${p.name}@${p.version} (file:${p.file}, sha256 ${p.sha256.slice(0, 12)}…)`);
    for (const d of plan.dependencies) lines.push(`  ${d.action.padEnd(14)} ${d.name}@${d.range}${d.dev ? " (dev)" : ""}`);
  }
  if (plan.patches.length) {
    lines.push("", "Patches:", ...plan.patches.map((p) => `  ${p.action.padEnd(14)} ${p.target}: register ${p.symbol}`));
  }
  if (plan.env.length) {
    lines.push("", "Environment (.env.example):", ...plan.env.map((e) => `  ${e.action.padEnd(14)} ${e.name}${e.secret ? " (secret)" : ""}`));
  }
  if (plan.warnings.length) lines.push("", "Warnings:", ...plan.warnings.map((w) => `  ! ${w}`));
  if (plan.nextSteps.length) lines.push("", "Next steps:", ...plan.nextSteps.map((s) => `  • ${s}`));
  if (plan.noop) lines.push("", "Nothing to change.");
  lines.push("", `Records: ${LOCK_FILE}`);
  return lines;
}
