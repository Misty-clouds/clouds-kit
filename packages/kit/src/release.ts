import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import {
  RELEASABLE,
  artifact as artifactSchema,
  blueprintManifest,
  capabilityManifest,
  moduleManifest,
  starterManifest,
  type Artifact,
  type BlueprintManifest,
  type Catalog,
} from "./schema";
import { KitError, readJson, sha256, stableJson, toPosix } from "./util";

const execFileAsync = promisify(execFile);
const ignored = new Set(["node_modules", "dist", ".test-dist", ".turbo", ".dart_tool", "build", ".DS_Store"]);

async function walk(root: string, dir = root): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (ignored.has(entry.name) || entry.isSymbolicLink()) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(root, path)));
    else if (entry.isFile()) out.push(toPosix(relative(root, path)));
  }
  return out;
}

async function subdirs(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  return (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !ignored.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** `/*@kit-include:contract/fixtures/x.json*\/` → that file's content, resolved from the capability root. */
async function expandIncludes(content: string, capabilityRoot: string | undefined, label: string): Promise<string> {
  const pattern = /\/\*@kit-include:([\w./-]+)\*\//g;
  // No .test() on the global pattern: it would advance lastIndex and make matchAll skip the first include.
  if (!content.includes("/*@kit-include:")) return content;
  if (!capabilityRoot) throw new KitError(`${label}: @kit-include is only available inside a capability`);
  let result = content;
  for (const match of content.matchAll(pattern)) {
    const path = join(capabilityRoot, match[1]!);
    if (relative(capabilityRoot, path).startsWith("..")) throw new KitError(`${label}: include escapes capability`);
    const included = (await readFile(path, "utf8")).trim();
    result = result.replace(match[0], () => included);
  }
  if (result.includes("/*@kit-include:")) throw new KitError(`${label}: unexpanded @kit-include`);
  return result;
}

async function collect(dir: string, capabilityRoot?: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const path of await walk(dir)) {
    files[path] = await expandIncludes(await readFile(join(dir, path), "utf8"), capabilityRoot, path);
  }
  return files;
}

function frontmatter(content: string): Record<string, string> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  return Object.fromEntries(
    match[1]!
      .split(/\r?\n/)
      .map((line) => line.match(/^([a-z_]+):\s*(.*)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => [m[1]!, m[2]!.replace(/^(['"])(.*)\1$/, "$2")])
  );
}

export interface KnownAssets {
  modules: Map<string, Map<string, { framework: string; capability: string }>>;
  starters: Map<string, Map<string, { framework: string }>>;
  /** Capability id → contract id. */
  capabilities: Map<string, string>;
}

/**
 * Release-time checks for a blueprint (ADR-0003): a releasable lifecycle for it and every choice,
 * pins that exist at exactly that version, frameworks and capabilities that agree, declared
 * capability contracts that match the capability, and every referenced template present.
 */
export function checkBlueprint(bp: BlueprintManifest, known: KnownAssets, files: Record<string, string>): string[] {
  const problems: string[] = [];
  const split = (ref: string) => ref.split("@") as [string, string];
  if (!RELEASABLE.has(bp.status)) problems.push(`status is ${bp.status}; only pilot, stable or deprecated blueprints are released`);
  if (known.starters.has(bp.id) || known.modules.has(bp.id)) problems.push(`id ${bp.id} is already used by a starter or module (create takes either)`);
  for (const capability of bp.capabilities) {
    const contract = known.capabilities.get(capability.id);
    if (contract === undefined) problems.push(`capability ${capability.id} does not exist in this catalog`);
    else if (capability.contract && capability.contract !== contract) problems.push(`capability ${capability.id} declares contract ${capability.contract}; the capability's is ${contract}`);
  }
  for (const [name, app] of Object.entries(bp.apps)) {
    for (const choice of app.choices) {
      const where = `apps.${name} ${choice.framework}`;
      if (!RELEASABLE.has(choice.status)) problems.push(`${where} is ${choice.status}; a released blueprint offers only built choices`);
      const [starterId, starterVersion] = split(choice.starter);
      const starter = known.starters.get(starterId)?.get(starterVersion);
      if (!starter) problems.push(`${where} pins starter ${choice.starter}, which is not released`);
      else if (starter.framework !== choice.framework) problems.push(`${where} pins starter ${choice.starter}, which is ${starter.framework}`);
      for (const [capability, ref] of Object.entries(choice.modules)) {
        const [moduleId, moduleVersion] = split(ref);
        const module = known.modules.get(moduleId)?.get(moduleVersion);
        if (!module) problems.push(`${where} pins module ${ref}, which is not released`);
        else {
          if (module.framework !== choice.framework) problems.push(`${where} pins module ${ref}, which is ${module.framework}`);
          if (module.capability !== capability) problems.push(`${where} pins ${ref} for ${capability}, but it implements ${module.capability}`);
        }
      }
      for (const example of choice.examples) {
        for (const file of example.files) if (!(file.source in files)) problems.push(`${where} example ${example.id}: missing files/${file.source}`);
      }
    }
  }
  for (const file of bp.files) if (!(file.source in files)) problems.push(`missing files/${file.source}`);
  for (const preset of [...bp.presets.ci, ...bp.presets.infra]) problems.push(`declares preset ${preset}; presets cannot be released yet (M6, M7)`);
  return problems;
}

export interface ReleaseReport {
  released: string[];
  unchanged: string[];
  errors: string[];
}

interface Pending {
  path: string;
  content: string;
  label: string;
}

/**
 * Build immutable release artifacts from source and regenerate the catalog.
 *
 * A released version never changes: if the source of an already-released
 * version differs from its artifact, release fails and asks for a version
 * bump. `check` performs the same comparison without writing, for CI.
 */
export async function release(root: string, options: { check: boolean }): Promise<ReleaseReport> {
  const report: ReleaseReport = { released: [], unchanged: [], errors: [] };
  const pending: Pending[] = [];
  // Package builds are slow and write tarballs, so they run only after everything validates.
  const packageJobs: (() => Promise<void>)[] = [];
  // Modules may pin any released package version, not only the one in source.
  const knownPackages = new Set<string>(
    existsSync(join(root, "releases", "packages"))
      ? (await readdir(join(root, "releases", "packages")))
          .map((file) => file.match(/^cloudstech-(.*)-(\d+\.\d+\.\d+(?:-[\w.]+)?)\.tgz$/))
          .filter((m): m is RegExpMatchArray => !!m)
          .map((m) => `@cloudstech/${m[1]}@${m[2]}`)
      : []
  );

  const stage = async (path: string, content: string, label: string) => {
    const absolute = join(root, path);
    if (existsSync(absolute)) {
      const existing = await readFile(absolute, "utf8");
      if (existing === content) report.unchanged.push(label);
      else report.errors.push(`${label}: source differs from the released artifact; bump the version`);
      return;
    }
    if (options.check) report.errors.push(`${label}: not released`);
    else pending.push({ path, content, label });
  };

  // Runtime packages: npm tarballs plus a source fingerprint for immutability.
  for (const capability of await subdirs(join(root, "capabilities"))) {
    for (const pkgDir of await subdirs(join(root, "capabilities", capability, "packages"))) {
      const dir = join(root, "capabilities", capability, "packages", pkgDir);
      const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8")) as { name: string; version: string };
      const files = await collect(dir);
      const fingerprint = sha256(stableJson(files));
      const base = `${pkg.name.replace(/^@/, "").replace("/", "-")}-${pkg.version}`;
      const fingerprintPath = join("releases", "packages", `${base}.source.sha256`);
      const tarball = join(root, "releases", "packages", `${base}.tgz`);
      const label = `${pkg.name}@${pkg.version}`;
      knownPackages.add(label);
      if (existsSync(join(root, fingerprintPath)) && existsSync(tarball)) {
        const released = (await readFile(join(root, fingerprintPath), "utf8")).trim();
        if (released === fingerprint) report.unchanged.push(label);
        else report.errors.push(`${label}: source differs from the released tarball; bump the version`);
        continue;
      }
      if (options.check) {
        report.errors.push(`${label}: not released`);
        continue;
      }
      packageJobs.push(async () => {
        await execFileAsync("pnpm", ["run", "build"], { cwd: dir, timeout: 300_000 });
        const out = await mkdtemp(join(tmpdir(), "kit-pack-"));
        await execFileAsync("pnpm", ["pack", "--pack-destination", out], { cwd: dir, timeout: 120_000 });
        const [packed] = (await readdir(out)).filter((name) => name.endsWith(".tgz"));
        if (!packed) throw new KitError(`pnpm pack produced no tarball for ${label}`);
        await mkdir(dirname(tarball), { recursive: true });
        await rename(join(out, packed), tarball);
        await rm(out, { recursive: true, force: true });
        await writeFile(join(root, fingerprintPath), fingerprint + "\n");
        report.released.push(label);
      });
    }
  }

  // What blueprints may pin: released artifacts plus what this run releases (ADR-0003).
  const known: KnownAssets = { modules: new Map(), starters: new Map(), capabilities: new Map() };
  const knowModule = (m: { id: string; version: string; framework: { id: string }; capability: string }) =>
    void (known.modules.get(m.id) ?? known.modules.set(m.id, new Map()).get(m.id)!).set(m.version, { framework: m.framework.id, capability: m.capability });
  const knowStarter = (m: { id: string; version: string; framework: { id: string } }) =>
    void (known.starters.get(m.id) ?? known.starters.set(m.id, new Map()).get(m.id)!).set(m.version, { framework: m.framework.id });
  for (const { artifact } of await releasedArtifacts(root, "modules")) knowModule(moduleManifest.parse(artifact.manifest));
  for (const { artifact } of await releasedArtifacts(root, "starters")) knowStarter(starterManifest.parse(artifact.manifest));
  for (const capability of await subdirs(join(root, "capabilities"))) {
    const path = join(root, "capabilities", capability, "capability.json");
    if (existsSync(path)) {
      const manifest = await readJson(path, capabilityManifest, `${capability}/capability.json`);
      known.capabilities.set(manifest.id, manifest.contract);
    }
  }

  // Modules.
  for (const capability of await subdirs(join(root, "capabilities"))) {
    const capabilityRoot = join(root, "capabilities", capability);
    for (const moduleDir of await subdirs(join(capabilityRoot, "modules"))) {
      const dir = join(capabilityRoot, "modules", moduleDir);
      const manifest = await readJson(join(dir, "module.json"), moduleManifest, `${moduleDir}/module.json`);
      if (manifest.id !== moduleDir) report.errors.push(`${moduleDir}: manifest id must match its folder`);
      if (manifest.capability !== capability) report.errors.push(`${moduleDir}: capability must be ${capability}`);
      const files = await collect(join(dir, "files"), capabilityRoot);
      for (const wanted of manifest.packages) {
        if (!knownPackages.has(`${wanted.name}@${wanted.version}`)) {
          report.errors.push(`${manifest.id}: runtime package ${wanted.name}@${wanted.version} is neither released nor in source`);
        }
      }
      for (const source of [...manifest.files.map((f) => f.source), ...manifest.migrations.map((m) => m.source)]) {
        if (!(source in files)) report.errors.push(`${manifest.id}: declared source missing: files/${source}`);
      }
      knowModule(manifest);
      const art: Artifact = { schema: "cloudstech.artifact/v1", kind: "module", id: manifest.id, version: manifest.version, manifest, files };
      await stage(join("releases", "modules", manifest.id, `${manifest.version}.json`), stableJson(art), `${manifest.id}@${manifest.version}`);
    }
  }

  // Starters.
  for (const starterDir of await subdirs(join(root, "starters"))) {
    const dir = join(root, "starters", starterDir);
    const manifest = await readJson(join(dir, "starter.json"), starterManifest, `${starterDir}/starter.json`);
    if (manifest.id !== starterDir) report.errors.push(`${starterDir}: starter id must match its folder`);
    knowStarter(manifest);
    const art: Artifact = {
      schema: "cloudstech.artifact/v1",
      kind: "starter",
      id: manifest.id,
      version: manifest.version,
      manifest,
      files: await collect(join(dir, "files")),
    };
    await stage(join("releases", "starters", manifest.id, `${manifest.version}.json`), stableJson(art), `${manifest.id}@${manifest.version}`);
  }

  // Blueprints: only releasable lifecycles, and only pins that are released (or released by this run).
  for (const blueprintDir of await subdirs(join(root, "blueprints"))) {
    const dir = join(root, "blueprints", blueprintDir);
    let manifest: BlueprintManifest;
    try {
      manifest = await readJson(join(dir, "blueprint.json"), blueprintManifest, `blueprints/${blueprintDir}/blueprint.json`);
    } catch (error) {
      report.errors.push(`${(error as Error).message}: ${((error as { details?: string[] }).details ?? []).join("; ")}`);
      continue;
    }
    if (manifest.id !== blueprintDir) report.errors.push(`${blueprintDir}: blueprint id must match its folder`);
    const files = await collect(join(dir, "files"));
    const problems = checkBlueprint(manifest, known, files);
    if (problems.length) {
      report.errors.push(...problems.map((p) => `${manifest.id}@${manifest.version}: ${p}`));
      continue;
    }
    const art: Artifact = { schema: "cloudstech.artifact/v1", kind: "blueprint", id: manifest.id, version: manifest.version, manifest, files };
    await stage(join("releases", "blueprints", manifest.id, `${manifest.version}.json`), stableJson(art), `blueprint ${manifest.id}@${manifest.version}`);
  }

  // Skills: every file in the folder, including agents/ metadata.
  for (const skillDir of await subdirs(join(root, "skills"))) {
    const files = await collect(join(root, "skills", skillDir));
    const meta = frontmatter(files["SKILL.md"] ?? "");
    if (meta.name !== skillDir || !meta.description || !meta.version || !semver.valid(meta.version)) {
      report.errors.push(`skills/${skillDir}: SKILL.md needs name (= folder), description and a semver version`);
      continue;
    }
    const art: Artifact = {
      schema: "cloudstech.artifact/v1",
      kind: "skill",
      id: skillDir,
      version: meta.version,
      manifest: {
        description: meta.description,
        frameworks: (meta.frameworks ?? "").replace(/[[\]]/g, "").split(",").map((s) => s.trim()).filter(Boolean),
      },
      files,
    };
    await stage(join("releases", "skills", skillDir, `${meta.version}.json`), stableJson(art), `skill ${skillDir}@${meta.version}`);
  }

  if (report.errors.length) return report;
  for (const job of packageJobs) await job();
  for (const item of pending) {
    await mkdir(dirname(join(root, item.path)), { recursive: true });
    await writeFile(join(root, item.path), item.content);
    report.released.push(item.label);
  }

  // Catalog: every released version, not just the current source.
  const catalog = await buildCatalog(root);
  const catalogText = stableJson(catalog);
  const sums = await checksums(root);
  if (options.check) {
    const current = existsSync(join(root, "catalog", "catalog.json"))
      ? await readFile(join(root, "catalog", "catalog.json"), "utf8")
      : "";
    if (current !== catalogText) report.errors.push("catalog/catalog.json is stale; run the release");
    const currentSums = existsSync(join(root, "releases", "SHA256SUMS"))
      ? await readFile(join(root, "releases", "SHA256SUMS"), "utf8")
      : "";
    if (currentSums !== sums) report.errors.push("releases/SHA256SUMS is stale; run the release");
  } else {
    await mkdir(join(root, "catalog"), { recursive: true });
    await writeFile(join(root, "catalog", "catalog.json"), catalogText);
    await writeFile(join(root, "releases", "SHA256SUMS"), sums);
  }
  return report;
}

async function checksums(root: string): Promise<string> {
  const files = (await walk(join(root, "releases"))).filter((path) => path !== "SHA256SUMS");
  const lines: string[] = [];
  for (const path of files) lines.push(`${sha256(await readFile(join(root, "releases", path)))}  ${path}`);
  return lines.join("\n") + "\n";
}

async function releasedArtifacts(root: string, kind: string) {
  const out: { artifact: Artifact; path: string; sha: string }[] = [];
  for (const id of await subdirs(join(root, "releases", kind))) {
    for (const file of (await readdir(join(root, "releases", kind, id))).filter((name) => name.endsWith(".json"))) {
      const path = toPosix(join("releases", kind, id, file));
      const raw = await readFile(join(root, path), "utf8");
      out.push({ artifact: artifactSchema.parse(JSON.parse(raw)), path, sha: sha256(raw) });
    }
  }
  return out;
}

export async function buildCatalog(root: string): Promise<Catalog> {
  const byVersion = <T extends { version: string }>(list: T[]) =>
    list.sort((a, b) => semver.rcompare(a.version, b.version));

  const modules = new Map<string, Catalog["modules"][number]>();
  for (const { artifact, path, sha } of await releasedArtifacts(root, "modules")) {
    const manifest = moduleManifest.parse(artifact.manifest);
    const existing = modules.get(manifest.id);
    const entry = { version: manifest.version, artifact: path, sha256: sha };
    // Summary and framework describe the newest version.
    if (!existing || semver.gt(manifest.version, existing.versions[0]!.version)) {
      modules.set(manifest.id, {
        id: manifest.id,
        capability: manifest.capability,
        framework: manifest.framework,
        summary: manifest.summary,
        versions: byVersion([entry, ...(existing?.versions ?? [])]),
      });
    } else existing.versions = byVersion([...existing.versions, entry]);
  }

  const starters = new Map<string, Catalog["starters"][number]>();
  for (const { artifact, path, sha } of await releasedArtifacts(root, "starters")) {
    const manifest = starterManifest.parse(artifact.manifest);
    const existing = starters.get(manifest.id);
    const entry = { version: manifest.version, artifact: path, sha256: sha };
    if (!existing || semver.gt(manifest.version, existing.versions[0]!.version)) {
      starters.set(manifest.id, {
        id: manifest.id,
        framework: manifest.framework,
        summary: manifest.summary,
        versions: byVersion([entry, ...(existing?.versions ?? [])]),
      });
    } else existing.versions = byVersion([...existing.versions, entry]);
  }

  const skills = new Map<string, Catalog["skills"][number]>();
  for (const { artifact, path, sha } of await releasedArtifacts(root, "skills")) {
    const meta = artifact.manifest as { description: string; frameworks: string[] };
    const existing = skills.get(artifact.id);
    const entry = { version: artifact.version, artifact: path, sha256: sha };
    if (!existing || semver.gt(artifact.version, existing.versions[0]!.version)) {
      skills.set(artifact.id, {
        id: artifact.id,
        summary: meta.description,
        frameworks: meta.frameworks,
        versions: byVersion([entry, ...(existing?.versions ?? [])]),
      });
    } else existing.versions = byVersion([...existing.versions, entry]);
  }

  const packages: Catalog["packages"] = [];
  for (const file of existsSync(join(root, "releases", "packages"))
    ? (await readdir(join(root, "releases", "packages"))).filter((name) => name.endsWith(".tgz")).sort()
    : []) {
    const match = basename(file, ".tgz").match(/^(.*)-(\d+\.\d+\.\d+(?:-[\w.]+)?)$/);
    if (!match) continue;
    const [, flat, version] = match;
    const name = flat!.startsWith("cloudstech-") ? `@cloudstech/${flat!.slice("cloudstech-".length)}` : flat!;
    packages.push({
      name,
      version: version!,
      artifact: toPosix(join("releases", "packages", file)),
      sha256: sha256(await readFile(join(root, "releases", "packages", file))),
    });
  }

  const blueprints = new Map<string, Catalog["blueprints"][number]>();
  for (const { artifact, path, sha } of await releasedArtifacts(root, "blueprints")) {
    const manifest = blueprintManifest.parse(artifact.manifest);
    const existing = blueprints.get(manifest.id);
    const entry = { version: manifest.version, artifact: path, sha256: sha };
    if (!existing || semver.gt(manifest.version, existing.versions[0]!.version)) {
      blueprints.set(manifest.id, {
        id: manifest.id,
        summary: manifest.summary,
        status: manifest.status,
        apps: Object.keys(manifest.apps),
        versions: byVersion([entry, ...(existing?.versions ?? [])]),
      });
    } else existing.versions = byVersion([...existing.versions, entry]);
  }

  const capabilities: Catalog["capabilities"] = [];
  for (const capability of await subdirs(join(root, "capabilities"))) {
    const path = join(root, "capabilities", capability, "capability.json");
    if (!existsSync(path)) continue;
    const manifest = await readJson(path, capabilityManifest, `${capability}/capability.json`);
    capabilities.push({
      id: manifest.id,
      summary: manifest.summary,
      contract: manifest.contract,
      status: manifest.status,
      modules: [...modules.values()].filter((m) => m.capability === manifest.id).map((m) => m.id).sort(),
    });
  }

  return {
    schema: "cloudstech.catalog/v2",
    blueprints: [...blueprints.values()].sort((a, b) => a.id.localeCompare(b.id)),
    capabilities,
    modules: [...modules.values()].sort((a, b) => a.id.localeCompare(b.id)),
    starters: [...starters.values()].sort((a, b) => a.id.localeCompare(b.id)),
    skills: [...skills.values()].sort((a, b) => a.id.localeCompare(b.id)),
    packages,
  };
}
