import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import { resolveModule, resolveSkill, resolveStarter, type OpenCatalog } from "./catalog";
import {
  JOURNAL_FILE,
  Journal,
  LOCK_FILE,
  PROFILE_FILE,
  assertNoJournal,
  fileHash,
  inspectProject,
  readLock,
  readProfile,
  writeLock,
} from "./project";
import { lockFile, projectProfile, type LockFile, type ProjectProfile, type StarterManifest } from "./schema";
import { render } from "./template";
import { runVerification } from "./verify";
import { KitError, findUp, resolveInside, setPath, sha256, stableJson, toPosix, toolkitVersion } from "./util";

const execFileAsync = promisify(execFile);
type Log = (line: string) => void;

function parseValue(value: string): unknown {
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null") return null;
  if (value.startsWith("[") || value.startsWith("{")) {
    try {
      return JSON.parse(value);
    } catch {
      /* keep as string */
    }
  }
  return value;
}

function applySets(target: Record<string, unknown>, sets: Record<string, string>): void {
  for (const [path, value] of Object.entries(sets)) setPath(target, path, parseValue(value));
}

function validProfile(raw: unknown): ProjectProfile {
  const parsed = projectProfile.safeParse(raw);
  if (!parsed.success) {
    throw new KitError(
      "Project profile is invalid",
      parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    );
  }
  return parsed.data;
}

// ─── create ───────────────────────────────────────────────────────────────────

/** Merge plain objects recursively; arrays and scalars in `source` replace. */
export function mergeDeep(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key];
    if (value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" && !Array.isArray(current)) {
      mergeDeep(current as Record<string, unknown>, value as Record<string, unknown>);
    } else target[key] = structuredClone(value);
  }
  return target;
}

export function appNameFromDir(dir: string): string {
  return resolve(dir).split(/[\\/]/).pop()!.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "app";
}

export interface RenderedStarter {
  manifest: StarterManifest;
  entry: { version: string; artifact: string; sha256: string };
  /** Path relative to the app → content, in artifact order. */
  files: [string, string][];
  profile: ProjectProfile;
  lock: LockFile;
  nextSteps: string[];
}

/**
 * Render a starter in memory: profile = starter profile ← `profile` overrides ← `--set` values,
 * validated, then every file rendered with that final profile. Nothing is written.
 */
export async function renderStarter(input: {
  open: OpenCatalog;
  starter: string;
  version?: string;
  name: string;
  profile?: Record<string, unknown>;
  sets: Record<string, string>;
}): Promise<RenderedStarter> {
  const { manifest, artifact, entry } = await resolveStarter(input.open, input.starter, input.version);
  const { name } = input;
  const context = { app: { name, dartName: name.replace(/-/g, "_") }, starter: { id: manifest.id, version: manifest.version } };
  const profile = structuredClone(manifest.profile) as Record<string, unknown>;
  profile.name = name;
  if (input.profile) mergeDeep(profile, input.profile);
  applySets(profile, input.sets);
  const validated = validProfile(JSON.parse(render(JSON.stringify(profile), context, "starter profile")));
  // Files see the final profile, so `--set server.port=4000` at creation reaches the generated code.
  const fileContext = { ...context, profile: validated };
  const files: [string, string][] = [];
  for (const [source, content] of Object.entries(artifact.files)) {
    const renamed = manifest.renames[source] ?? source;
    files.push([render(renamed, fileContext, `starter path ${source}`), render(content, fileContext, `${manifest.id}/${source}`)]);
  }
  const lock = lockFile.parse({
    schema: "cloudskit.lock/v1",
    toolkit: toolkitVersion,
    starter: { id: manifest.id, version: manifest.version, sha256: entry.sha256, createdAt: new Date().toISOString(), verify: manifest.verify },
  });
  const nextSteps = manifest.nextSteps.map((step) => render(step, fileContext, "next step"));
  return { manifest: manifest as StarterManifest, entry, files, profile: validated, lock, nextSteps };
}

/** Install an app's dependencies after its files are committed. Throws a KitError naming the command. */
export async function installAppDependencies(root: string, packageManager: string | undefined, log: Log): Promise<string | undefined> {
  if (existsSync(join(root, "package.json"))) {
    const pm = packageManager ?? "npm";
    log(`Installing dependencies with ${pm} in ${root}…`);
    try {
      await execFileAsync(pm, ["install"], { cwd: root, timeout: 600_000, maxBuffer: 32 * 1024 * 1024 });
    } catch (error) {
      const e = error as { stderr?: string; message: string };
      throw new KitError(`${pm} install failed`, (e.stderr ?? e.message).trim().split("\n").slice(-10));
    }
    return `${pm} install`;
  }
  if (existsSync(join(root, "pubspec.yaml"))) {
    log(`Fetching Dart packages in ${root}…`);
    try {
      await execFileAsync("flutter", ["pub", "get"], { cwd: root, timeout: 600_000 });
    } catch (error) {
      throw new KitError("flutter pub get failed", [(error as Error).message.split("\n")[0]!]);
    }
    return "flutter pub get";
  }
  return undefined;
}

export async function createFromStarter(input: {
  open: OpenCatalog;
  starter: string;
  version?: string;
  dir: string;
  sets: Record<string, string>;
  packageManager?: string;
  install: boolean;
  log: Log;
}): Promise<{ root: string; files: string[] }> {
  const root = resolve(input.dir);
  if (existsSync(root) && (await readdir(root)).length) throw new KitError(`${root} exists and is not empty`);
  const rendered = await renderStarter({ open: input.open, starter: input.starter, version: input.version, name: appNameFromDir(root), sets: input.sets });

  const createdRoot = !existsSync(root);
  await mkdir(root, { recursive: true });
  const journal = await Journal.begin(root, `create ${rendered.manifest.id}@${rendered.manifest.version}`);
  const written: string[] = [];
  try {
    for (const [path, content] of rendered.files) {
      await journal.write(resolveInside(root, path, root), content);
      written.push(path);
    }
    await journal.write(join(root, PROFILE_FILE), stableJson(rendered.profile));
    await writeLock(journal, root, rendered.lock);
    await journal.commit();
  } catch (error) {
    await journal.rollback();
    if (createdRoot) await rm(root, { recursive: true, force: true });
    throw error;
  }

  if (input.install) {
    try {
      await installAppDependencies(root, input.packageManager, input.log);
    } catch (error) {
      const e = error as KitError;
      throw new KitError(`Created ${root}, but ${e.message}. Fix the cause and re-run it there.`, e.details);
    }
  }
  for (const step of rendered.nextSteps) input.log(`  • ${step}`);
  return { root, files: written };
}

// ─── profile ──────────────────────────────────────────────────────────────────

/**
 * Build a profile from what the repository already says about itself.
 * Every inferred value is reported so a human confirms it before modules are
 * installed against it — tenancy in particular is never silently assumed.
 */
export async function initProfile(root: string, sets: Record<string, string>, force: boolean, log: Log): Promise<ProjectProfile> {
  if (existsSync(join(root, PROFILE_FILE)) && !force) throw new KitError(`${PROFILE_FILE} already exists (use --force to replace it)`);
  const info = await inspectProject(root);
  const instructionFiles: string[] = [];
  let instructionText = "";
  for (const dir of [...new Set([root, info.boundary])]) {
    for (const name of ["AGENTS.md", "CLAUDE.md"]) {
      const path = join(dir, name);
      if (!existsSync(path)) continue;
      instructionFiles.push(toPosix(relative(root, path)) || name);
      instructionText += (await readFile(path, "utf8")) + "\n";
    }
  }
  const inferred: string[] = [];
  // Tenancy is an authorization boundary, so it is never inferred. Keyword
  // matching is not safe: one app's rules may say "not multi-tenant" and list
  // organization_id as forbidden; another's may mention "single-owner shortcut" as banned.
  if (!sets["tenancy.mode"]) {
    const hints = instructionText
      .split("\n")
      .filter((line) => /tenan|organization_id|single[- ]owner/i.test(line))
      .slice(0, 6)
      .map((line) => `hint: ${line.trim().slice(0, 140)}`);
    throw new KitError("Set tenancy explicitly: --set tenancy.mode=single|organization", [
      ...(hints.length ? hints : ["no tenancy statements found in the instruction files"]),
    ]);
  }

  const deps = { ...info.packageJson?.devDependencies, ...info.packageJson?.dependencies };
  const engine = deps.kysely ? "kysely" : "none";
  if (engine === "kysely") inferred.push("persistence.engine = kysely (kysely dependency)");

  let design: string | null = null;
  for (const skillsDir of ["skills", ".agents/skills", ".claude/skills"]) {
    const dir = join(info.boundary, skillsDir);
    if (!existsSync(dir)) continue;
    const match = (await readdir(dir)).find((name) => /design-system$/.test(name));
    if (match) {
      design = match;
      inferred.push(`design.skill = ${match} (${toPosix(relative(root, join(dir, match)))})`);
      break;
    }
  }
  const guidelines: string[] = [];
  const designDocs = join(info.boundary, "docs", "design");
  if (existsSync(designDocs)) {
    for (const file of (await readdir(designDocs)).filter((name) => name.endsWith(".md"))) {
      guidelines.push(toPosix(relative(root, join(designDocs, file))));
    }
  }

  const raw: Record<string, unknown> = {
    schema: "cloudskit.profile/v1",
    name: info.packageJson?.name ?? info.pubspec?.name ?? root.split(/[\\/]/).pop(),
    tenancy: { mode: sets["tenancy.mode"], ownerKey: "owner" },
    persistence: { engine },
    design: { skill: design, guidelines },
    instructions: instructionFiles,
  };
  if (info.frameworks.nextjs) raw.web = { transport: "fetch" };
  if (info.frameworks.flutter && info.pubspec?.name) {
    const riverpod = !!info.pubspec.dependencies && "flutter_riverpod" in info.pubspec.dependencies;
    raw.flutter = { package: info.pubspec.name, stateManagement: riverpod ? "riverpod" : "none" };
    inferred.push(`flutter.stateManagement = ${riverpod ? "riverpod" : "none"} (pubspec.yaml)`);
  }
  applySets(raw, sets);
  const profile = validProfile(raw);
  const journal = await Journal.begin(root, "profile init");
  try {
    await journal.write(join(root, PROFILE_FILE), stableJson(profile));
    await journal.commit();
  } catch (error) {
    await journal.rollback();
    throw error;
  }
  log(`Wrote ${PROFILE_FILE}`);
  if (inferred.length) log("Inferred — confirm before installing modules:\n" + inferred.map((line) => `  • ${line}`).join("\n"));
  if (Object.keys(sets).length) log("Set explicitly:\n" + Object.entries(sets).map(([k, v]) => `  • ${k} = ${v}`).join("\n"));
  return profile;
}

// ─── skills ───────────────────────────────────────────────────────────────────

export async function installSkills(input: {
  root: string;
  open: OpenCatalog;
  names: string[];
  target: string;
  force: boolean;
  log: Log;
}): Promise<string[]> {
  const info = await inspectProject(input.root);
  const lock = await readLock(input.root);
  const wanted = input.names.length
    ? input.names
    : input.open.catalog.skills
        .filter((skill) => skill.frameworks.includes("any") || skill.frameworks.some((f) => f in info.frameworks))
        .map((skill) => skill.id);
  if (!wanted.length) throw new KitError("No skills match this project's frameworks");
  const journal = await Journal.begin(input.root, `skills install ${wanted.join(" ")}`);
  const installed: string[] = [];
  try {
    for (const id of wanted) {
      const { artifact, entry } = await resolveSkill(input.open, id);
      const dir = toPosix(join(input.target, id));
      const recorded = lock.skills[id];
      if (recorded) {
        // The lock holds the hash of the files as installed; compare what is on disk now.
        const current: Record<string, string> = {};
        for (const path of Object.keys(artifact.files)) {
          const absolute = join(input.root, recorded.dir, path);
          if (existsSync(absolute)) current[path] = await readFile(absolute, "utf8");
        }
        const edited = sha256(stableJson(current)) !== recorded.sha256;
        if (!edited && recorded.version === entry.version && recorded.dir === dir) {
          input.log(`  unchanged   ${id}@${entry.version}`);
          continue;
        }
        if (edited && !input.force) {
          input.log(`  ! skipped   ${id}: ${recorded.dir} was edited locally (use --force to replace it)`);
          continue;
        }
      }
      for (const [path, content] of Object.entries(artifact.files)) {
        await journal.write(resolveInside(input.root, join(dir, path), input.root), content);
      }
      lock.skills[id] = { version: entry.version, sha256: sha256(stableJson(artifact.files)), dir };
      installed.push(`${id}@${entry.version}`);
      input.log(`  installed   ${id}@${entry.version} → ${dir}`);
    }
    await writeLock(journal, input.root, lock);
    await journal.commit();
  } catch (error) {
    await journal.rollback();
    throw error;
  }
  return installed;
}

// ─── doctor ───────────────────────────────────────────────────────────────────

export interface Finding {
  level: "ok" | "warn" | "error";
  message: string;
}

export async function doctor(input: {
  root: string;
  open?: OpenCatalog;
  verify: boolean;
  log: Log;
}): Promise<{ findings: Finding[]; verification?: Awaited<ReturnType<typeof runVerification>> }> {
  const { root } = input;
  const findings: Finding[] = [];
  const add = (level: Finding["level"], message: string) => findings.push({ level, message });

  if (existsSync(join(root, JOURNAL_FILE))) {
    await assertNoJournal(root).catch((error: KitError) => add("error", `${error.message} ${error.details.join(" ")}`));
  }
  let profile: ProjectProfile | undefined;
  try {
    profile = await readProfile(root);
    add("ok", `profile ${profile.name}: tenancy ${profile.tenancy.mode}, persistence ${profile.persistence.engine}, design ${profile.design.skill ?? "none"}`);
    for (const file of profile.instructions) {
      if (!existsSync(join(root, file))) add("warn", `profile lists instructions ${file}, which does not exist`);
    }
  } catch (error) {
    add("error", (error as Error).message);
  }

  if (!existsSync(join(root, LOCK_FILE))) {
    add("warn", `no ${LOCK_FILE}: nothing installed by the toolkit`);
    return { findings };
  }
  const lock = await readLock(root).catch((error: Error) => {
    add("error", error.message);
    return undefined;
  });
  if (!lock) return { findings };
  const info = await inspectProject(root);
  if (lock.starter) add("ok", `starter ${lock.starter.id}@${lock.starter.version}`);

  for (const [id, entry] of Object.entries(lock.modules)) {
    let problems = 0;
    if (input.open) {
      try {
        const resolved = await resolveModule(input.open, id, entry.version);
        if (resolved.entry.sha256 !== entry.artifact.sha256) {
          add("error", `${id}@${entry.version}: catalog artifact checksum differs from the installed record`);
          problems++;
        }
        const found = info.frameworks[resolved.manifest.framework.id];
        if (!found || (found !== "unknown" && !semver.satisfies(found, resolved.manifest.framework.range))) {
          add("error", `${id}: requires ${resolved.manifest.framework.id} ${resolved.manifest.framework.range}; project has ${found ?? "none"}`);
          problems++;
        }
      } catch (error) {
        add("warn", `${id}@${entry.version}: ${(error as Error).message}`);
      }
    }
    for (const file of entry.files) {
      const current = await fileHash(join(root, file.path));
      if (current === undefined) {
        add(file.ownership === "generated" ? "error" : "warn", `${id}: missing ${file.path}${file.ownership === "generated" ? " (re-run `kit add` to restore)" : ""}`);
        problems++;
      } else if (current !== file.sha256 && file.ownership === "generated") {
        add("warn", `${id}: ${file.path} edited since installation; the next upgrade will report a conflict for it`);
      }
    }
    for (const conflict of entry.conflicts) {
      if (existsSync(join(root, conflict))) {
        add("warn", `${id}: unresolved upgrade conflict — merge ${conflict} into its file, then delete it`);
        problems++;
      }
    }
    for (const pkg of entry.packages) {
      const current = await fileHash(join(root, pkg.file));
      const spec = info.packageJson?.dependencies?.[pkg.name];
      if (current !== pkg.sha256) {
        add("error", `${id}: vendored ${pkg.file} ${current ? "checksum differs" : "is missing"}`);
        problems++;
      } else if (spec !== `file:${pkg.file}`) {
        add("warn", `${id}: package.json ${pkg.name} is "${spec ?? "absent"}", expected file:${pkg.file}`);
      }
    }
    for (const migration of entry.migrations) {
      if (!existsSync(join(root, migration.path))) add("warn", `${id}: migration ${migration.path} is missing`);
    }
    if (!problems) add("ok", `${id}@${entry.version}: ${entry.files.length} files, ${entry.migrations.length} migrations`);
  }
  for (const [id, skill] of Object.entries(lock.skills)) {
    add(existsSync(join(root, skill.dir, "SKILL.md")) ? "ok" : "warn", `skill ${id}@${skill.version} in ${skill.dir}`);
  }

  let verification;
  if (input.verify) {
    const profiles = [...(lock.starter?.verify ?? []), ...Object.values(lock.modules).flatMap((m) => m.verify)];
    if (!profiles.length && !profile?.verification.commands?.length) add("warn", "no verification profiles recorded");
    else {
      verification = await runVerification(root, profiles, profile, input.log);
      add(verification.passed ? "ok" : "error", `verification ${verification.passed ? "passed" : "failed"} (.cloudskit/verification.json)`);
    }
  }
  return { findings, verification };
}

export function findProjectRoot(start: string): string {
  return findUp(start, [PROFILE_FILE]) ?? start;
}
