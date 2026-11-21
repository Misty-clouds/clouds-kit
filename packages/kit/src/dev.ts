import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { inspectProject, readProfile } from "./project";
import type { ProjectManifest } from "./schema";
import { KitError } from "./util";

/**
 * `clouds-kit dev`: start each app's OWN dev command with the project's connections
 * wired into its environment (ADR-0004 §6). It never replaces an app's tooling:
 * an app without a dev command is reported, not guessed at.
 *
 * Wiring, from project.json and each app's profile:
 *   - an app with `server.port` gets PORT;
 *   - a client gets its API base (`web.apiBaseEnv`, or `--dart-define=<flutter.apiBaseDefine>`)
 *     pointing at the backend it connects to;
 *   - a backend gets the browser clients' dev origins in `server.corsOriginsEnv`.
 * Flutter needs a device, so it starts only when named in `--only`; otherwise its command is printed.
 */

export interface DevProcess {
  app: string;
  cwd: string;
  argv: string[];
  /** Only the variables the toolkit sets; the process also inherits the caller's environment. */
  env: Record<string, string>;
}

export interface DevPlan {
  processes: DevProcess[];
  notes: string[];
}

export async function planDev(root: string, manifest: ProjectManifest, only?: string[]): Promise<DevPlan> {
  for (const name of only ?? []) if (!manifest.apps[name]) throw new KitError(`--only ${name}: no such app (apps: ${Object.keys(manifest.apps).join(", ")})`);
  const url = (name: string) => {
    const port = manifest.apps[name]?.devPort;
    return port ? `http://localhost:${port}` : undefined;
  };
  const processes: DevProcess[] = [];
  const notes: string[] = [];
  for (const [name, app] of Object.entries(manifest.apps)) {
    if (only && !only.includes(name)) continue;
    const cwd = join(root, app.path);
    const profile = await readProfile(cwd).catch(() => undefined);
    const env: Record<string, string> = {};
    const defines: string[] = [];
    if (app.devPort) env.PORT = String(app.devPort);
    for (const connection of manifest.connections.filter((c) => c.from === name)) {
      const target = url(connection.to);
      if (!target) {
        notes.push(`${name} → ${connection.to}: ${connection.to} has no devPort in project.json, so nothing is wired`);
        continue;
      }
      if (profile?.web) env[profile.web.apiBaseEnv] = target;
      if (profile?.flutter) defines.push(`--dart-define=${profile.flutter.apiBaseDefine}=${target}`);
    }
    const origins = manifest.connections
      .filter((c) => c.to === name && manifest.apps[c.from]?.role === "web")
      .map((c) => url(c.from))
      .filter((u): u is string => !!u);
    if (origins.length && profile?.server?.corsOriginsEnv) env[profile.server.corsOriginsEnv] = origins.join(",");

    if (app.framework === "flutter") {
      const argv = ["flutter", "run", ...defines];
      if (only?.includes(name)) processes.push({ app: name, cwd, argv, env: {} });
      else {
        notes.push(`${name}: start it on a device with \`cd ${app.path} && ${argv.join(" ")}\` (or \`clouds-kit dev --only ${name}\`)`);
        if (defines.some((d) => d.includes("localhost"))) notes.push(`${name}: an Android emulator reaches the host at http://10.0.2.2, not localhost`);
      }
      continue;
    }
    const info = await inspectProject(cwd).catch(() => undefined);
    if (!info?.packageJson?.scripts?.dev) {
      notes.push(`${name}: no "dev" script in ${app.path}/package.json — add one; clouds-kit dev only runs the app's own command`);
      continue;
    }
    if (!existsSync(join(cwd, "node_modules"))) notes.push(`${name}: dependencies are not installed (run \`clouds-kit project install --all\`)`);
    processes.push({ app: name, cwd, argv: [info.packageManager ?? "npm", "run", "dev"], env });
  }
  return { processes, notes };
}

/** Run every process with prefixed output. Resolves with the first non-zero exit code (stopping the rest), or 0. */
export function runDev(processes: DevProcess[], log: (line: string) => void): Promise<number> {
  if (!processes.length) return Promise.resolve(0);
  const width = Math.max(...processes.map((p) => p.app.length));
  const children: ChildProcess[] = [];
  let stopping = false;
  return new Promise((resolveExit) => {
    let remaining = processes.length;
    let exitCode = 0;
    const stopAll = (signal: NodeJS.Signals = "SIGTERM") => {
      stopping = true;
      for (const child of children) {
        // Each app runs in its own process group so the package manager's children stop too.
        if (child.pid && child.exitCode === null) {
          try {
            process.kill(-child.pid, signal);
          } catch {
            /* already gone */
          }
        }
      }
    };
    const onSignal = () => {
      exitCode = exitCode || 130;
      stopAll();
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    for (const proc of processes) {
      const prefix = `[${proc.app.padEnd(width)}] `;
      log(`${prefix}$ ${proc.argv.join(" ")}${Object.keys(proc.env).length ? `   (${Object.entries(proc.env).map(([k, v]) => `${k}=${v}`).join(" ")})` : ""}`);
      const child = spawn(proc.argv[0]!, proc.argv.slice(1), { cwd: proc.cwd, env: { ...process.env, ...proc.env }, detached: true, stdio: ["ignore", "pipe", "pipe"] });
      children.push(child);
      let finished = false;
      const finish = (code: number | null, signal: NodeJS.Signals | null) => {
        if (finished) return;
        finished = true;
        if (!stopping) log(`${prefix}exited (${signal ?? code})`);
        if (!stopping && code !== 0) {
          exitCode = code ?? 1;
          stopAll();
        }
        remaining -= 1;
        if (remaining === 0) {
          process.removeListener("SIGINT", onSignal);
          process.removeListener("SIGTERM", onSignal);
          resolveExit(exitCode);
        }
      };
      for (const stream of [child.stdout, child.stderr]) {
        let buffer = "";
        stream?.setEncoding("utf8");
        stream?.on("data", (chunk: string) => {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) log(prefix + line);
        });
        stream?.on("end", () => buffer && log(prefix + buffer));
      }
      child.on("error", (error) => {
        log(`${prefix}could not start: ${error.message}`);
        finish(1, null);
      });
      child.on("close", finish);
    }
  });
}
