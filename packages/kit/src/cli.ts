import { relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { createFromBlueprint, describeBlueprintPlan, installProject, type Prompter } from "./blueprint";
import { planDev, runDev } from "./dev";
import type { AppRole } from "./schema";
import { openCatalog, resolveModule, resolveStarter, type OpenCatalog } from "./catalog";
import { createFromStarter, doctor, initProfile, installSkills } from "./commands";
import { applyInstall, describePlan, planInstall } from "./install";
import { PROFILE_FILE, inspectProject, readLock, readProfile } from "./project";
import { release } from "./release";
import { KitError, findUp, stableJson, toolkitVersion } from "./util";
import {
  assertQuiet,
  findWorkspaceRoot,
  initProject,
  projectLevel,
  primaryFramework,
  projectDoctor,
  readProjectLock,
  readProjectManifest,
  recoverAll,
  refreshProjectLock,
  resolveTarget,
  syncProject,
  type Target,
} from "./workspace";

const USAGE = `clouds-kit ${toolkitVersion} — CloudsKit

  create <starter> <dir> [--version <range>] [--set path=value]… [--pm pnpm|npm] [--no-install]
  create <blueprint> <name> [--backend <fw|none>] [--web <fw|none>] [--mobile <fw|none>] [--yes]
         [--with <capability>]… [--without <capability>]… [--dir <dir>] [--set [app:]path=value]…
         [--no-examples] [--pm npm|pnpm] [--no-install] [--dry-run] [--json] [--dev]
  dev [--only app,app] [--print]          (at a project root: each app's own dev command, wired)
  kit list [--json]
  kit info <module|capability|starter> [--target <app>] [--version <range>] [--json]
  kit add <module|capability>[@<range>] [--target <app>] [--module <id>] [--set option=value]… [--dry-run] [--no-install] [--json]
  kit upgrade <module|capability> [--target <app>] [--to <range>] [--dry-run] [--no-install] [--json]
  kit recover                            (at a project root: the root and every app)
  skills list
  skills install [skill…] [--dir .agents/skills] [--force]
  profile init [--set path=value]… [--force]
  profile show
  project init [--name <name>] [--app name=path]… [--force]
  project show | project sync | project install [--all]
  doctor [--verify] [--json]             (at a project root: every app, and the project records)
  release [--check]                      (toolkit maintainers, from the toolkit root)

--target <app>: an app name from .cloudskit/project.json, or an app directory.
Global: --cwd <dir>  --catalog <dir | git+url#ref>  (or CLOUDS_KIT_CATALOG)
Through the CloudsKit CLI the same commands are \`clouds create|kit|skills|profile|project|doctor …\`.`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
  sets: Record<string, string>;
  apps: string[];
  lists: Map<string, string[]>;
}

function parse(argv: string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  const sets: Record<string, string> = {};
  const apps: string[] = [];
  const lists = new Map<string, string[]>();
  const valued = new Set(["--cwd", "--catalog", "--version", "--to", "--pm", "--target", "--dir", "--module", "--name", "--set", "--app", "--backend", "--web", "--mobile", "--only"]);
  const repeated = new Set(["--with", "--without"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const [name, inline] = arg.includes("=") && !arg.startsWith("--set=") && !arg.startsWith("--app=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    if (name === "--set" || arg.startsWith("--set=")) {
      const value = arg.startsWith("--set=") ? arg.slice(6) : argv[++i];
      const eq = value?.indexOf("=") ?? -1;
      if (!value || eq < 1) throw new KitError("--set expects path=value");
      sets[value.slice(0, eq)] = value.slice(eq + 1);
      continue;
    }
    if (name === "--app" || arg.startsWith("--app=")) {
      const value = arg.startsWith("--app=") ? arg.slice(6) : argv[++i];
      if (!value || value.startsWith("--")) throw new KitError("--app expects name=path");
      apps.push(value);
      continue;
    }
    if (repeated.has(name!)) {
      const value = inline ?? argv[++i];
      if (!value || value.startsWith("--")) throw new KitError(`${name} expects a capability id`);
      lists.set(name!, [...(lists.get(name!) ?? []), ...value.split(",").filter(Boolean)]);
      continue;
    }
    if (valued.has(name!)) {
      // A bare `--version` (no range after it) asks for the toolkit's own version.
      if (name === "--version" && inline === undefined && (argv[i + 1] === undefined || argv[i + 1]!.startsWith("--"))) {
        flags.set(name, true);
        continue;
      }
      const value = inline ?? argv[++i];
      if (value === undefined || value.startsWith("--")) throw new KitError(`${name} expects a value`);
      flags.set(name!, value);
    } else flags.set(name!, true);
  }
  return { positional, flags, sets, apps, lists };
}

// A closed stdout (e.g. `| head`) must never abort an operation half-way.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
  });
}
const out = (line = "") => process.stdout.write(line + "\n");
const flag = (args: Args, name: string) => args.flags.get(name);
const str = (args: Args, name: string) => {
  const value = args.flags.get(name);
  return typeof value === "string" ? value : undefined;
};

/**
 * `kit add|upgrade|info <capability>` → the module implementing it for the
 * target app's framework. A module id passes through unchanged. Zero matches
 * is a blocker; several require `--module` (ROADMAP M1).
 */
async function resolveModuleId(
  open: OpenCatalog,
  id: string,
  target: Target,
  kind: "add" | "upgrade" | "info",
  chosen?: string
): Promise<{ moduleId: string; note?: string }> {
  const capability = open.catalog.capabilities.find((c) => c.id === id);
  if (!capability || open.catalog.modules.some((m) => m.id === id)) return { moduleId: id };
  const frameworkOf = (moduleId: string) => open.catalog.modules.find((m) => m.id === moduleId)?.framework.id ?? "unknown";
  const list = capability.modules.map((m) => `${m} (${frameworkOf(m)})`).join(", ");
  if (chosen) {
    if (!capability.modules.includes(chosen)) throw new KitError(`${chosen} does not implement ${id}`, [`implementations: ${list}`]);
    return { moduleId: chosen };
  }
  const where = target.workspace?.app ?? (relative(process.cwd(), target.appRoot) || ".");
  if (kind === "upgrade") {
    const installed = Object.entries((await readLock(target.appRoot)).modules).filter(([, m]) => m.capability === id).map(([moduleId]) => moduleId);
    if (installed.length === 1) return { moduleId: installed[0]!, note: `${id} → ${installed[0]} (installed in ${where})` };
    if (!installed.length) throw new KitError(`${id} is not installed in ${where}`, [`install it first: clouds-kit kit add ${id}${target.workspace ? ` --target ${where}` : ""}`]);
    throw new KitError(`Several ${id} modules are installed in ${where}: choose one with --module`, installed);
  }
  const framework = target.workspace
    ? target.workspace.manifest.apps[target.workspace.app]!.framework
    : primaryFramework((await inspectProject(target.appRoot)).frameworks);
  const matches = capability.modules.filter((m) => frameworkOf(m) === framework);
  if (!matches.length) {
    throw new KitError(`No ${id} implementation for ${framework ?? "this app (no supported framework detected)"} in ${where}`, [`implementations: ${list}`]);
  }
  if (matches.length > 1) throw new KitError(`Several ${id} implementations match ${framework}: choose one with --module`, matches);
  return { moduleId: matches[0]!, note: `${id} → ${matches[0]} (${framework}, ${where})` };
}

async function main(argv: string[]): Promise<number> {
  const args = parse(argv);
  const [command, sub, ...rest] = args.positional;
  const cwd = resolve(str(args, "--cwd") ?? process.cwd());
  const json = flag(args, "--json") === true;
  const catalog = () => openCatalog(str(args, "--catalog"));

  if (!command && flag(args, "--version") === true) {
    out(toolkitVersion);
    return 0;
  }
  if (!command || command === "help" || flag(args, "--help")) {
    out(USAGE);
    return command ? 0 : 1;
  }

  if (command === "release") {
    const report = await release(cwd, { check: flag(args, "--check") === true });
    for (const line of report.released) out(`  released    ${line}`);
    for (const line of report.unchanged) out(`  unchanged   ${line}`);
    for (const line of report.errors) out(`  ✗ ${line}`);
    return report.errors.length ? 1 : 0;
  }

  if (command === "create") {
    const [starter, dir] = [sub, rest[0]];
    if (!starter || !dir) throw new KitError("Usage: create <starter> <dir> | create <blueprint> <name>");
    const open = await catalog();
    if (open.catalog.blueprints.some((b) => b.id === starter)) {
      const roles: Partial<Record<AppRole, string>> = {};
      for (const role of ["backend", "web", "mobile"] as const) {
        const value = str(args, `--${role}`);
        if (value !== undefined) roles[role] = value;
      }
      const interactive = !json && process.stdin.isTTY === true && process.stdout.isTTY === true;
      const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined;
      const prompter: Prompter | undefined = rl ? { ask: (q) => rl.question(q), note: (line) => out(line) } : undefined;
      const dryRun = flag(args, "--dry-run") === true;
      let result;
      try {
        result = await createFromBlueprint({
          open,
          blueprint: starter,
          version: str(args, "--version"),
          name: dir,
          dir: resolve(cwd, str(args, "--dir") ?? dir),
          selection: { roles, with: args.lists.get("--with") ?? [], without: args.lists.get("--without") ?? [], yes: flag(args, "--yes") === true },
          sets: args.sets,
          examples: flag(args, "--no-examples") !== true,
          packageManager: str(args, "--pm"),
          install: flag(args, "--no-install") !== true && !dryRun,
          dryRun,
          prompter,
          log: json ? () => {} : out,
        });
      } finally {
        rl?.close();
      }
      if (json) {
        out(JSON.stringify(result, null, 2));
        return 0;
      }
      if (dryRun) {
        for (const line of describeBlueprintPlan(result.plan)) out(line);
        out("\nDry run: nothing was written.");
        return 0;
      }
      const where = relative(process.cwd(), result.plan.root) || ".";
      out(`\nCreated ${result.plan.name} (${result.plan.writes} files, ${result.plan.apps.map((a) => `${a.name}: ${a.framework}`).join(", ")}).`);
      for (const p of result.pending) out(`  ! pending in ${p.app}: ${p.step} — ${p.reason}`);
      out("Next steps:");
      for (const step of [...result.plan.nextSteps, `Prove it: clouds-kit doctor --verify --cwd ${where}`]) out(`  • ${step}`);
      if (flag(args, "--dev") === true) {
        if (result.pending.length) throw new KitError("Not starting dev processes: install steps are pending", ["Run `clouds-kit project install`, then `clouds-kit dev`."]);
        const manifest = await readProjectManifest(result.plan.root);
        const plan = await planDev(result.plan.root, manifest);
        for (const note of plan.notes) out(`  • ${note}`);
        return runDev(plan.processes, out);
      }
      return 0;
    }
    const result = await createFromStarter({
      open,
      starter,
      version: str(args, "--version"),
      dir: resolve(cwd, dir),
      sets: args.sets,
      packageManager: str(args, "--pm"),
      install: flag(args, "--no-install") !== true,
      log: out,
    });
    out(`Created ${result.root} (${result.files.length} files). Next: clouds-kit doctor --verify --cwd ${dir}`);
    return 0;
  }

  if (command === "profile") {
    const root = sub === "init" ? cwd : (findUp(cwd, [PROFILE_FILE]) ?? cwd);
    if (sub === "init") {
      await initProfile(root, args.sets, flag(args, "--force") === true, out);
      return 0;
    }
    if (sub === "show") {
      out(stableJson(await readProfile(root)).trimEnd());
      return 0;
    }
    throw new KitError("Usage: profile init|show");
  }

  if (command === "project") {
    if (sub === "init") {
      const open = await catalog().catch(() => undefined);
      await initProject({ root: cwd, name: str(args, "--name"), apps: args.apps, force: flag(args, "--force") === true, open, log: out });
      if (!open) out("(catalog unavailable: the contract map is empty until `clouds-kit project sync` runs with one)");
      return 0;
    }
    const ws = findWorkspaceRoot(cwd);
    if (!ws) throw new KitError("No .cloudskit/project.json here or above", ["Run `clouds-kit project init` at the repository root."]);
    if (sub === "show") {
      const manifest = await readProjectManifest(ws);
      const lock = await readProjectLock(ws);
      if (json) {
        out(JSON.stringify({ root: ws, manifest, lock }, null, 2));
        return 0;
      }
      out(`project ${manifest.name} (${ws})`);
      for (const [name, app] of Object.entries(manifest.apps)) {
        const starter = lock?.apps[name]?.starter;
        out(`  ${name.padEnd(12)} ${app.role.padEnd(8)} ${app.framework.padEnd(13)} ${app.path}${starter ? `  starter ${starter.id}@${starter.version}` : ""}`);
      }
      if (manifest.capabilities.length) out(`capabilities: ${manifest.capabilities.join(", ")}`);
      for (const c of manifest.connections) out(`connection: ${c.from} → ${c.to} (${c.contract}, auth ${c.auth})`);
      for (const [contract, entry] of Object.entries(lock?.contracts ?? {})) {
        out(`contract ${contract}: provider ${entry.provider ?? "none"}; ${Object.entries(entry.implementations).map(([a, m]) => `${a} ${m}`).join(", ")}`);
      }
      if (!lock) out("no project.lock.json — run `clouds-kit project sync`");
      return 0;
    }
    if (sub === "install") {
      const remaining = await installProject(ws, flag(args, "--all") === true, out);
      return remaining.length ? 1 : 0;
    }
    if (sub === "sync") {
      const open = await catalog().catch(() => undefined);
      if (!open) out("! catalog unavailable: app records refresh, the recorded contract map is kept");
      await syncProject(ws, open, out);
      return 0;
    }
    throw new KitError("Usage: project init|show|sync|install");
  }

  if (command === "dev") {
    const ws = findWorkspaceRoot(cwd);
    if (!ws) throw new KitError("No .cloudskit/project.json here or above", ["clouds-kit dev runs at a project root (created from a blueprint or adopted with `project init`)."]);
    const manifest = await readProjectManifest(ws);
    const only = str(args, "--only")?.split(",").filter(Boolean);
    const plan = await planDev(ws, manifest, only);
    if (json || flag(args, "--print") === true) {
      if (json) out(JSON.stringify(plan, null, 2));
      else {
        for (const p of plan.processes) out(`${p.app}: (cd ${relative(cwd, p.cwd) || "."} && ${Object.entries(p.env).map(([k, v]) => `${k}=${v} `).join("")}${p.argv.join(" ")})`);
        for (const note of plan.notes) out(`  • ${note}`);
      }
      return 0;
    }
    for (const note of plan.notes) out(`  • ${note}`);
    if (!plan.processes.length) throw new KitError("Nothing to start");
    return runDev(plan.processes, out);
  }

  if (command === "doctor") {
    const open = await catalog().catch(() => undefined);
    const verify = flag(args, "--verify") === true;
    const ws = projectLevel(cwd);
    if (ws) {
      const result = await projectDoctor({ root: ws, open, verify, log: json ? () => {} : out });
      if (json) out(JSON.stringify(result, null, 2));
      else for (const f of result.findings) out(`${f.level === "ok" ? "  ✓" : f.level === "warn" ? "  !" : "  ✗"} ${f.message}`);
      return result.findings.some((f) => f.level === "error") ? 1 : 0;
    }
    const root = findUp(cwd, [PROFILE_FILE]) ?? cwd;
    const result = await doctor({ root, open, verify, log: json ? () => {} : out });
    if (json) out(JSON.stringify(result, null, 2));
    else for (const f of result.findings) out(`${f.level === "ok" ? "  ✓" : f.level === "warn" ? "  !" : "  ✗"} ${f.message}`);
    return result.findings.some((f) => f.level === "error") ? 1 : 0;
  }

  if (command === "skills") {
    const open = await catalog();
    if (sub === "list") {
      for (const skill of open.catalog.skills) {
        out(`${skill.id.padEnd(26)} ${skill.versions[0]!.version.padEnd(8)} [${skill.frameworks.join(", ")}] ${skill.summary}`);
      }
      return 0;
    }
    if (sub === "install") {
      let dir = str(args, "--dir");
      const legacy = str(args, "--target");
      if (legacy !== undefined) {
        // `--target` means "which app" everywhere else (ADR-0004); here it was a folder.
        process.stderr.write("! skills install --target is deprecated: use --dir (it will select an app in a later version)\n");
        dir ??= legacy;
      }
      const { appRoot: root } = await resolveTarget(cwd);
      await assertQuiet(root);
      const installed = await installSkills({
        root,
        open,
        names: rest,
        target: dir ?? ".agents/skills",
        force: flag(args, "--force") === true,
        log: out,
      });
      out(installed.length ? `Installed ${installed.length} skill(s).` : "Skills are up to date.");
      return 0;
    }
    throw new KitError("Usage: skills list|install");
  }

  if (command === "kit") {
    if (sub === "recover") {
      const results = await recoverAll(cwd);
      if (!results.length) out("Nothing to recover.");
      for (const r of results) out(`Restored ${r.restored.length} path(s) from the interrupted operation in ${r.root}.`);
      return 0;
    }
    const open = await catalog();
    if (sub === "list") {
      if (json) {
        out(JSON.stringify(open.catalog, null, 2));
        return 0;
      }
      out(`Catalog: ${open.source}\n\nCapabilities:`);
      for (const cap of open.catalog.capabilities) {
        out(`  ${cap.id} (${cap.status}, contract ${cap.contract}) — ${cap.summary}`);
        for (const id of cap.modules) {
          const module = open.catalog.modules.find((m) => m.id === id)!;
          out(`    ${id.padEnd(22)} ${module.framework.id} ${module.framework.range}  versions ${module.versions.map((v) => v.version).join(", ")}`);
        }
      }
      out("\nStarters:");
      for (const s of open.catalog.starters) out(`  ${s.id.padEnd(24)} ${s.framework.id} ${s.framework.version}  versions ${s.versions.map((v) => v.version).join(", ")} — ${s.summary}`);
      out("\nSkills:");
      for (const s of open.catalog.skills) out(`  ${s.id.padEnd(24)} ${s.versions[0]!.version}  [${s.frameworks.join(", ")}]`);
      return 0;
    }
    if (sub === "info") {
      const spec = rest[0];
      if (!spec) throw new KitError("Usage: kit info <id>");
      const targetName = str(args, "--target");
      const capability = open.catalog.capabilities.find((c) => c.id === spec);
      if (capability && !targetName) {
        if (json) out(JSON.stringify(capability, null, 2));
        else out(`${capability.id}: ${capability.summary}\ncontract ${capability.contract}, status ${capability.status}\nimplementations: ${capability.modules.join(", ")}`);
        return 0;
      }
      if (open.catalog.starters.some((s) => s.id === spec)) {
        const { manifest, entry } = await resolveStarter(open, spec, str(args, "--version"));
        out(json ? JSON.stringify({ manifest, artifact: entry }, null, 2) : stableJson(manifest).trimEnd());
        return 0;
      }
      const target: Target = targetName ? await resolveTarget(cwd, targetName) : { appRoot: findUp(cwd, [PROFILE_FILE]) ?? cwd };
      const { moduleId: id, note } = await resolveModuleId(open, spec, target, "info", str(args, "--module"));
      if (note && !json) out(note);
      const { manifest, entry } = await resolveModule(open, id, str(args, "--version"));
      let compatibility: string[] | undefined;
      let installedNote: string | undefined;
      const root = target.appRoot;
      const profile = await readProfile(root).catch(() => undefined);
      if (profile) {
        const resolved = await resolveModule(open, id, manifest.version);
        const lock = await readLock(root);
        const installed = lock.modules[id]?.version;
        if (installed === manifest.version) installedNote = `installed at ${installed}`;
        else {
          const plan = await planInstall({ root, open, resolved, kind: installed ? "upgrade" : "add", overrides: args.sets });
          compatibility = plan.blockers;
          if (installed) installedNote = `installed at ${installed}; upgrade to ${manifest.version} ${plan.blockers.length ? "blocked" : "available"}`;
        }
      }
      if (json) {
        out(JSON.stringify({ manifest, artifact: entry, compatibility , installed: installedNote }, null, 2));
        return 0;
      }
      out(`${manifest.id} ${manifest.version} — ${manifest.summary}`);
      out(`capability ${manifest.capability}; ${manifest.framework.id} ${manifest.framework.range}; verify: ${manifest.verify.join(", ")}`);
      if (Object.keys(manifest.requires.packages).length) out(`requires packages: ${Object.entries(manifest.requires.packages).map(([k, v]) => `${k} ${v}`).join(", ")}`);
      if (Object.keys(manifest.requires.pubspec).length) out(`requires pubspec: ${Object.entries(manifest.requires.pubspec).map(([k, v]) => `${k} ${v}`).join(", ")}`);
      if (manifest.requires.profile.length) out(`requires profile: ${manifest.requires.profile.join(", ")}`);
      if (manifest.options.length) out("options:\n" + manifest.options.map((o) => `  ${o.key}${o.default ? ` (default ${o.default})` : ""} — ${o.description}`).join("\n"));
      if (manifest.packages.length) out("runtime packages: " + manifest.packages.map((p) => `${p.name}@${p.version}`).join(", "));
      if (Object.keys(manifest.dependencies).length) out("adds dependencies: " + Object.entries(manifest.dependencies).map(([k, v]) => `${k}@${v}`).join(", "));
      if (manifest.env.length) out("environment:\n" + manifest.env.map((e) => `  ${e.name}${e.required ? "" : " (optional)"}${e.secret ? " (secret)" : ""} — ${e.description}`).join("\n"));
      out("files:\n" + manifest.files.map((f) => `  ${f.ownership.padEnd(9)} ${f.target}${f.when ? `  when ${f.when}` : ""}`).join("\n"));
      if (manifest.migrations.length) out("migrations:\n" + manifest.migrations.map((m) => `  ${m.engine} ${m.dir}/NNN_${m.name}`).join("\n"));
      if (manifest.patches.length) out("patches:\n" + manifest.patches.map((p) => `  ${p.target}: register ${p.symbol}`).join("\n"));
      if (manifest.upgrades.length) out("upgrade paths:\n" + manifest.upgrades.map((u) => `  from ${u.from}: ${u.notes}`).join("\n"));
      out("provenance:\n" + manifest.provenance.sources.map((s) => `  ${s.repository}@${s.commit.slice(0, 7)}: ${s.paths.join(", ")}`).join("\n"));
      out(`artifact ${entry.artifact} sha256 ${entry.sha256}`);
      if (installedNote) out(`this project: ${installedNote}`);
      if (compatibility) out(compatibility.length ? "this project: incompatible\n" + compatibility.map((b) => `  ✗ ${b}`).join("\n") : "this project: compatible");
      return 0;
    }
    if (sub === "add" || sub === "upgrade") {
      const spec = rest[0];
      if (!spec) throw new KitError(`Usage: kit ${sub} <module|capability>`);
      const [requested, inlineRange] = spec.split("@") as [string, string?];
      const target = await resolveTarget(cwd, str(args, "--target"));
      const root = target.appRoot;
      await assertQuiet(root);
      const { moduleId: id, note } = await resolveModuleId(open, requested, target, sub, str(args, "--module"));
      if (note && !json) out(note);
      const resolved = await resolveModule(open, id, inlineRange ?? str(args, sub === "add" ? "--version" : "--to"));
      const plan = await planInstall({ root, open, resolved, kind: sub, overrides: args.sets });
      const dryRun = flag(args, "--dry-run") === true;
      if (json) out(JSON.stringify({ ...plan, files: plan.files.map(({ content: _c, ...f }) => f) }, null, 2));
      else for (const line of describePlan(plan)) out(line);
      if (plan.blockers.length) return 1;
      if (dryRun || plan.noop) return 0;
      const ws = target.workspace;
      await applyInstall({
        root,
        plan,
        install: flag(args, "--no-install") !== true,
        log: out,
        // An app listed in project.json changes under one project-root journal, together with the project lock (ADR-0006).
        ...(ws ? { journalRoot: ws.root, beforeCommit: async (journal) => void (await refreshProjectLock(journal, ws.root, open)) } : {}),
      });
      if (!json) out(`\n${sub === "upgrade" ? "Upgraded" : "Installed"} ${plan.module.id}@${plan.module.version}${ws ? ` in ${ws.app}` : ""}. Run \`clouds-kit doctor --verify\` to prove it.`);
      return 0;
    }
  }

  out(USAGE);
  return 1;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    if (error instanceof KitError) {
      process.stderr.write(`✗ ${error.message}\n${error.details.map((d) => `  ${d}\n`).join("")}`);
    } else {
      process.stderr.write(`✗ ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
    }
    process.exitCode = 1;
  });
