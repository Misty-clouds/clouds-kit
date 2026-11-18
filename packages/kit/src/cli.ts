import { resolve } from "node:path";
import { openCatalog, resolveModule, resolveStarter } from "./catalog";
import { createFromStarter, doctor, findProjectRoot, initProfile, installSkills } from "./commands";
import { applyInstall, describePlan, planInstall } from "./install";
import { assertNoJournal, readLock, readProfile, recover } from "./project";
import { release } from "./release";
import { KitError, stableJson, toolkitVersion } from "./util";

const USAGE = `clouds-kit ${toolkitVersion} — Cloudstech toolkit

  create <starter> <dir> [--version <range>] [--set path=value]… [--pm pnpm|npm] [--no-install]
  kit list [--json]
  kit info <module|capability|starter> [--version <range>] [--json]
  kit add <module>[@<range>] [--set option=value]… [--dry-run] [--no-install] [--json]
  kit upgrade <module> [--to <range>] [--dry-run] [--no-install] [--json]
  kit recover
  skills list
  skills install [skill…] [--target .agents/skills] [--force]
  profile init [--set path=value]… [--force]
  profile show
  doctor [--verify] [--json]
  release [--check]                      (toolkit maintainers, from the toolkit root)

Global: --cwd <project dir>  --catalog <dir | git+url#ref>  (or CLOUDS_KIT_CATALOG)
Through the Cloudstech CLI the same commands are \`clouds create|kit|skills|profile|doctor …\`.`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
  sets: Record<string, string>;
}

function parse(argv: string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  const sets: Record<string, string> = {};
  const valued = new Set(["--cwd", "--catalog", "--version", "--to", "--pm", "--target", "--set"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const [name, inline] = arg.includes("=") && !arg.startsWith("--set=") ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg, undefined];
    if (name === "--set" || arg.startsWith("--set=")) {
      const value = arg.startsWith("--set=") ? arg.slice(6) : argv[++i];
      const eq = value?.indexOf("=") ?? -1;
      if (!value || eq < 1) throw new KitError("--set expects path=value");
      sets[value.slice(0, eq)] = value.slice(eq + 1);
      continue;
    }
    if (valued.has(name!)) {
      const value = inline ?? argv[++i];
      if (value === undefined || value.startsWith("--")) throw new KitError(`${name} expects a value`);
      flags.set(name!, value);
    } else flags.set(name!, true);
  }
  return { positional, flags, sets };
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

async function main(argv: string[]): Promise<number> {
  const args = parse(argv);
  const [command, sub, ...rest] = args.positional;
  const cwd = resolve(str(args, "--cwd") ?? process.cwd());
  const json = flag(args, "--json") === true;
  const catalog = () => openCatalog(str(args, "--catalog"));

  if (!command || command === "help" || flag(args, "--help")) {
    out(USAGE);
    return command ? 0 : 1;
  }
  if (command === "--version" || flag(args, "--version") === true) {
    out(toolkitVersion);
    return 0;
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
    if (!starter || !dir) throw new KitError("Usage: create <starter> <dir>");
    const result = await createFromStarter({
      open: await catalog(),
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
    const root = sub === "init" ? cwd : findProjectRoot(cwd);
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

  if (command === "doctor") {
    const root = findProjectRoot(cwd);
    const open = await catalog().catch(() => undefined);
    const result = await doctor({ root, open, verify: flag(args, "--verify") === true, log: json ? () => {} : out });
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
      const root = findProjectRoot(cwd);
      await assertNoJournal(root);
      const installed = await installSkills({
        root,
        open,
        names: rest,
        target: str(args, "--target") ?? ".agents/skills",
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
      const root = findProjectRoot(cwd);
      const restored = await recover(root);
      out(restored ? `Restored ${restored.length} path(s) from the interrupted operation.` : "Nothing to recover.");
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
      const id = rest[0];
      if (!id) throw new KitError("Usage: kit info <id>");
      const capability = open.catalog.capabilities.find((c) => c.id === id);
      if (capability) {
        if (json) out(JSON.stringify(capability, null, 2));
        else out(`${capability.id}: ${capability.summary}\ncontract ${capability.contract}, status ${capability.status}\nimplementations: ${capability.modules.join(", ")}`);
        return 0;
      }
      if (open.catalog.starters.some((s) => s.id === id)) {
        const { manifest, entry } = await resolveStarter(open, id, str(args, "--version"));
        out(json ? JSON.stringify({ manifest, artifact: entry }, null, 2) : stableJson(manifest).trimEnd());
        return 0;
      }
      const { manifest, entry } = await resolveModule(open, id, str(args, "--version"));
      let compatibility: string[] | undefined;
      let installedNote: string | undefined;
      const root = findProjectRoot(cwd);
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
      if (!spec) throw new KitError(`Usage: kit ${sub} <module>`);
      const [id, inlineRange] = spec.split("@") as [string, string?];
      const root = findProjectRoot(cwd);
      await assertNoJournal(root);
      const resolved = await resolveModule(open, id, inlineRange ?? str(args, sub === "add" ? "--version" : "--to"));
      const plan = await planInstall({ root, open, resolved, kind: sub, overrides: args.sets });
      const dryRun = flag(args, "--dry-run") === true;
      if (json) out(JSON.stringify({ ...plan, files: plan.files.map(({ content: _c, ...f }) => f) }, null, 2));
      else for (const line of describePlan(plan)) out(line);
      if (plan.blockers.length) return 1;
      if (dryRun || plan.noop) return 0;
      await applyInstall({ root, plan, install: flag(args, "--no-install") !== true, log: out });
      if (!json) out(`\n${sub === "upgrade" ? "Upgraded" : "Installed"} ${plan.module.id}@${plan.module.version}. Run \`clouds-kit doctor --verify\` to prove it.`);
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
