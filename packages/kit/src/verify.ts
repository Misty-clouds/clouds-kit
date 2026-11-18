import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { VERIFICATION_FILE, inspectProject, readLock, type ProjectInfo } from "./project";
import type { ProjectProfile, VerificationProfileId } from "./schema";
import { stableJson, toolkitVersion } from "./util";

const execFileAsync = promisify(execFile);

export interface VerificationResult {
  profile: string;
  command: string;
  exitCode: number;
  durationMs: number;
  outputTail: string;
}

export interface VerificationRecord {
  schema: "cloudstech.verification/v1";
  toolkit: string;
  at: string;
  starter: string | null;
  modules: Record<string, string>;
  passed: boolean;
  results: VerificationResult[];
}

/**
 * Verification profiles: the commands that prove an application still works
 * after the toolkit changed it. A project can replace them with
 * `verification.commands` in its profile (argv split on whitespace; no shell).
 */
export function verificationCommands(
  profiles: readonly string[],
  info: ProjectInfo,
  profile?: ProjectProfile
): { profile: string; argv: string[] }[] {
  if (profile?.verification.commands?.length) {
    return profile.verification.commands.map((command) => ({ profile: "project", argv: command.trim().split(/\s+/) }));
  }
  const commands: { profile: string; argv: string[] }[] = [];
  for (const id of new Set(profiles) as Set<VerificationProfileId>) {
    if (id === "node-typescript") {
      const pm = info.packageManager ?? "npm";
      const scripts = info.packageJson?.scripts ?? {};
      if (!scripts.typecheck) {
        commands.push({ profile: id, argv: pm === "npm" ? ["npx", "--no-install", "tsc", "--noEmit"] : [pm, "exec", "tsc", "--noEmit"] });
      }
      for (const script of ["typecheck", "lint", "test", "build"]) {
        if (scripts[script]) commands.push({ profile: id, argv: [pm, "run", script] });
      }
    }
    if (id === "flutter") {
      commands.push({ profile: id, argv: ["flutter", "analyze", "--no-fatal-infos"] });
      if (existsSync(join(info.root, "test"))) commands.push({ profile: id, argv: ["flutter", "test"] });
    }
  }
  return commands;
}

export async function runVerification(
  root: string,
  profiles: readonly string[],
  profile: ProjectProfile | undefined,
  log: (line: string) => void
): Promise<VerificationRecord> {
  const info = await inspectProject(root);
  const lock = await readLock(root);
  const results: VerificationResult[] = [];
  for (const { profile: id, argv } of verificationCommands(profiles, info, profile)) {
    const command = argv.join(" ");
    log(`$ ${command}`);
    const started = performance.now();
    let exitCode = 0;
    let output = "";
    try {
      const { stdout, stderr } = await execFileAsync(argv[0]!, argv.slice(1), {
        cwd: root,
        timeout: 900_000,
        maxBuffer: 64 * 1024 * 1024,
        env: { ...process.env, CI: "1" },
      });
      output = stdout + stderr;
    } catch (error) {
      const e = error as { code?: number | string; stdout?: string; stderr?: string; message: string };
      exitCode = typeof e.code === "number" ? e.code : 1;
      output = (e.stdout ?? "") + (e.stderr ?? e.message);
    }
    const durationMs = Math.round(performance.now() - started);
    log(`  → exit ${exitCode} in ${(durationMs / 1000).toFixed(1)}s`);
    results.push({ profile: id, command, exitCode, durationMs, outputTail: output.trim().split("\n").slice(-25).join("\n") });
    if (exitCode !== 0) break;
  }
  const record: VerificationRecord = {
    schema: "cloudstech.verification/v1",
    toolkit: toolkitVersion,
    at: new Date().toISOString(),
    starter: lock.starter ? `${lock.starter.id}@${lock.starter.version}` : null,
    modules: Object.fromEntries(Object.entries(lock.modules).map(([id, entry]) => [id, entry.version])),
    passed: results.length > 0 && results.every((result) => result.exitCode === 0),
    results,
  };
  await mkdir(join(root, ".cloudstech"), { recursive: true });
  await writeFile(join(root, VERIFICATION_FILE), stableJson(record));
  return record;
}
