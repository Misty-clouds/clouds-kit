import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import {
  artifact as artifactSchema,
  capabilityManifest,
  moduleManifest,
  starterManifest,
  type Artifact,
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
      const art: Artifact = { schema: "cloudstech.artifact/v1", kind: "module", id: manifest.id, version: manifest.version, manifest, files };
      await stage(join("releases", "modules", manifest.id, `${manifest.version}.json`), stableJson(art), `${manifest.id}@${manifest.version}`);
    }
  }

  // Starters.
  for (const starterDir of await subdirs(join(root, "starters"))) {
    const dir = join(root, "starters", starterDir);
    const manifest = await readJson(join(dir, "starter.json"), starterManifest, `${starterDir}/starter.json`);
    if (manifest.id !== starterDir) report.errors.push(`${starterDir}: starter id must match its folder`);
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
    schema: "cloudstech.catalog/v1",
    capabilities,
    modules: [...modules.values()].sort((a, b) => a.id.localeCompare(b.id)),
    starters: [...starters.values()].sort((a, b) => a.id.localeCompare(b.id)),
    skills: [...skills.values()].sort((a, b) => a.id.localeCompare(b.id)),
    packages,
  };
}
