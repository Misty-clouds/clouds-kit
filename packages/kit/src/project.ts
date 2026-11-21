import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rm, rmdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import semver from "semver";
import YAML from "yaml";
import { z } from "zod";
import { lockFile, projectProfile, type LockFile, type ProjectProfile } from "./schema";
import { KitError, findUp, readJson, sha256, stableJson, toPosix, toolkitVersion } from "./util";

export const KIT_DIR = ".cloudstech";
export const PROFILE_FILE = `${KIT_DIR}/profile.json`;
export const LOCK_FILE = `${KIT_DIR}/kit.lock.json`;
export const JOURNAL_FILE = `${KIT_DIR}/journal.json`;
export const VERIFICATION_FILE = `${KIT_DIR}/verification.json`;

export interface PackageJson {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  packageManager?: string;
}

export interface Pubspec {
  name?: string;
  environment?: { sdk?: string };
  dependencies?: Record<string, unknown>;
  dev_dependencies?: Record<string, unknown>;
}

export interface ProjectInfo {
  root: string;
  /** The enclosing workspace/repository; generated paths may not leave it. */
  boundary: string;
  packageJson?: PackageJson;
  pubspec?: Pubspec;
  packageManager: "pnpm" | "npm" | "yarn" | "bun" | undefined;
  frameworks: Record<string, string>;
}

export async function inspectProject(root: string): Promise<ProjectInfo> {
  const packageJson = existsSync(join(root, "package.json"))
    ? (JSON.parse(await readFile(join(root, "package.json"), "utf8")) as PackageJson)
    : undefined;
  const pubspec = existsSync(join(root, "pubspec.yaml"))
    ? ((YAML.parse(await readFile(join(root, "pubspec.yaml"), "utf8")) ?? {}) as Pubspec)
    : undefined;
  const lockRoot = findUp(root, ["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "bun.lockb", "bun.lock"]);
  const packageManager = !packageJson
    ? undefined
    : !lockRoot
      ? "npm"
      : existsSync(join(lockRoot, "pnpm-lock.yaml"))
        ? "pnpm"
        : existsSync(join(lockRoot, "yarn.lock"))
          ? "yarn"
          : existsSync(join(lockRoot, "package-lock.json"))
            ? "npm"
            : "bun";
  const boundary = findUp(root, [".git", "pnpm-workspace.yaml"]) ?? root;
  const deps = { ...packageJson?.devDependencies, ...packageJson?.dependencies };
  const frameworks: Record<string, string> = {};
  const version = (range: string | undefined) => (range ? semver.minVersion(range)?.version : undefined);
  if (deps["@nestjs/core"]) frameworks.nestjs = version(deps["@nestjs/core"]) ?? "unknown";
  if (deps.express) frameworks.express = version(deps.express) ?? "unknown";
  if (deps.next) frameworks.nextjs = version(deps.next) ?? "unknown";
  if (deps.react) frameworks.react = version(deps.react) ?? "unknown";
  if (deps["react-native"]) frameworks["react-native"] = version(deps["react-native"]) ?? "unknown";
  if (pubspec?.dependencies && "flutter" in pubspec.dependencies) {
    frameworks.flutter = version(pubspec.environment?.sdk) ?? "unknown";
  }
  return { root, boundary, packageJson, pubspec, packageManager, frameworks };
}

export async function readProfile(root: string): Promise<ProjectProfile> {
  if (!existsSync(join(root, PROFILE_FILE))) {
    throw new KitError(`No project profile at ${PROFILE_FILE}`, [
      "Run `clouds-kit profile init` and review it before installing modules.",
    ]);
  }
  return readJson(join(root, PROFILE_FILE), projectProfile, PROFILE_FILE);
}

export async function readLock(root: string): Promise<LockFile> {
  if (!existsSync(join(root, LOCK_FILE))) return lockFile.parse({ schema: "cloudstech.lock/v1", toolkit: toolkitVersion });
  return readJson(join(root, LOCK_FILE), lockFile, LOCK_FILE);
}

export async function fileHash(path: string): Promise<string | undefined> {
  return existsSync(path) ? sha256(await readFile(path)) : undefined;
}

/**
 * A crash-safe journal of every path an operation touches.
 *
 * Before the first write to a path, its original bytes (or its absence) are
 * recorded and the journal is flushed to disk. A failing operation rolls back
 * from the journal; a killed process leaves the journal behind, and every
 * later command refuses to run until `clouds-kit kit recover` restores it.
 */
const journalSchema = z.object({
  id: z.string(),
  command: z.string(),
  startedAt: z.string(),
  entries: z.array(z.object({ path: z.string(), existed: z.boolean(), backup: z.string().optional() })),
  /** Directories this operation created (recorded before creation), removed again on restore when empty. */
  dirs: z.array(z.string()).default([]),
  /** The operation created the root itself (a blueprint `create`): restore removes it when empty. */
  createdRoot: z.boolean().default(false),
});
type JournalData = z.infer<typeof journalSchema>;

export class Journal {
  private readonly touched = new Set<string>();
  private writes = 0;

  private constructor(
    private readonly root: string,
    private readonly data: JournalData,
    private readonly failpoints: boolean
  ) {}

  /**
   * `failpoints: false` exempts a journal from the test hooks below: blueprint staging runs
   * ordinary installs in a scratch directory, and only the journal over the real project may fail.
   */
  static async begin(root: string, command: string, options: { createdRoot?: boolean; failpoints?: boolean } = {}): Promise<Journal> {
    await assertNoJournal(root);
    const data: JournalData = {
      id: new Date().toISOString().replace(/[:.]/g, "-") + "-" + process.pid,
      command,
      startedAt: new Date().toISOString(),
      entries: [],
      dirs: existsSync(join(root, KIT_DIR)) ? [] : [KIT_DIR],
      createdRoot: options.createdRoot ?? false,
    };
    const journal = new Journal(root, data, options.failpoints ?? true);
    await journal.flush();
    return journal;
  }

  /** Record every missing directory between the root and `dir` before creating it. */
  private async ensureDir(dir: string): Promise<void> {
    const missing: string[] = [];
    for (let current = dir; !existsSync(current) && relative(this.root, current) && !relative(this.root, current).startsWith(".."); current = dirname(current)) {
      missing.push(toPosix(relative(this.root, current)));
    }
    if (missing.length) {
      this.data.dirs.push(...missing.reverse());
      await this.flush();
    }
    await mkdir(dir, { recursive: true });
  }

  private get backupDir() {
    return join(this.root, KIT_DIR, "journal", this.data.id);
  }

  private async flush() {
    await mkdir(join(this.root, KIT_DIR), { recursive: true });
    await writeFile(join(this.root, JOURNAL_FILE), JSON.stringify(this.data, null, 2));
  }

  /** Record a path before it is first modified. Absolute paths only. */
  async track(path: string): Promise<void> {
    const rel = toPosix(relative(this.root, path));
    if (this.touched.has(rel)) return;
    this.touched.add(rel);
    const existed = existsSync(path);
    let backup: string | undefined;
    if (existed) {
      backup = String(this.data.entries.length);
      await mkdir(this.backupDir, { recursive: true });
      await copyFile(path, join(this.backupDir, backup));
    }
    this.data.entries.push({ path: rel, existed, backup });
    await this.flush();
  }

  async write(path: string, content: string | Buffer): Promise<void> {
    await this.track(path);
    this.failpoint();
    await this.ensureDir(dirname(path));
    await writeFile(path, content);
  }

  async copy(from: string, to: string): Promise<void> {
    await this.track(to);
    this.failpoint();
    await this.ensureDir(dirname(to));
    await copyFile(from, to);
  }

  async remove(path: string): Promise<void> {
    await this.track(path);
    this.failpoint();
    await rm(path, { force: true });
  }

  /**
   * Test hooks: CLOUDS_KIT_TEST_FAIL_AT=n throws on the n-th write (exercises
   * rollback); CLOUDS_KIT_TEST_CRASH_AT=n exits the process without cleanup
   * (exercises `kit recover`). Both are inert unless set.
   */
  private failpoint() {
    if (!this.failpoints) return;
    this.writes += 1;
    if (Number(process.env.CLOUDS_KIT_TEST_CRASH_AT) === this.writes) process.exit(137);
    if (Number(process.env.CLOUDS_KIT_TEST_FAIL_AT) === this.writes) {
      throw new KitError(`Injected failure at write ${this.writes}`);
    }
  }

  async commit(): Promise<void> {
    await rm(join(this.root, KIT_DIR, "journal"), { recursive: true, force: true });
    await rm(join(this.root, JOURNAL_FILE), { force: true });
  }

  async rollback(): Promise<string[]> {
    return restore(this.root, this.data);
  }
}

async function restore(root: string, data: JournalData): Promise<string[]> {
  const restored: string[] = [];
  for (const entry of [...data.entries].reverse()) {
    const path = join(root, entry.path);
    if (entry.existed && entry.backup !== undefined) {
      await mkdir(dirname(path), { recursive: true });
      await copyFile(join(root, KIT_DIR, "journal", data.id, entry.backup), path);
    } else {
      await unlink(path).catch(() => undefined);
    }
    restored.push(entry.path);
  }
  await rm(join(root, KIT_DIR, "journal"), { recursive: true, force: true });
  await rm(join(root, JOURNAL_FILE), { force: true });
  // Directories the operation created go too, deepest first, but only when nothing else lives in them.
  for (const dir of [...data.dirs].sort((a, b) => b.split("/").length - a.split("/").length)) {
    await rmdir(join(root, dir)).catch(() => undefined);
  }
  if (data.createdRoot) await rmdir(root).catch(() => undefined);
  return restored;
}

/** `where` names the journal's directory when it is not the one the user is working in. */
export async function assertNoJournal(root: string, where?: string): Promise<void> {
  if (existsSync(join(root, JOURNAL_FILE))) {
    const data = journalSchema.parse(JSON.parse(await readFile(join(root, JOURNAL_FILE), "utf8")));
    throw new KitError(`An earlier \`${data.command}\`${where ? ` in ${where}` : ""} (started ${data.startedAt}) did not finish.`, [
      `Run \`clouds-kit kit recover\`${where ? ` (at the project root it restores every app)` : ""} to restore every file it touched, then retry.`,
    ]);
  }
}

export async function recover(root: string): Promise<string[] | undefined> {
  if (!existsSync(join(root, JOURNAL_FILE))) return undefined;
  return restore(root, journalSchema.parse(JSON.parse(await readFile(join(root, JOURNAL_FILE), "utf8"))));
}

export async function writeLock(journal: Journal, root: string, lock: LockFile): Promise<void> {
  await journal.write(join(root, LOCK_FILE), stableJson({ ...lock, toolkit: toolkitVersion }));
}
