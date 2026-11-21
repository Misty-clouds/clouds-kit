import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import semver from "semver";
import {
  artifact as artifactSchema,
  blueprintManifest,
  catalog as catalogSchema,
  moduleManifest,
  starterManifest,
  type Artifact,
  type Catalog,
  type ModuleManifest,
  type StarterManifest,
} from "./schema";
import { KitError, readJson, sha256 } from "./util";

const execFileAsync = promisify(execFile);

export interface OpenCatalog {
  root: string;
  source: string;
  catalog: Catalog;
}

function isGitSpec(spec: string): boolean {
  return spec.startsWith("git+") || spec.endsWith(".git") || /\.git#/.test(spec);
}

/**
 * Where the catalog comes from, in order: --catalog, CLOUDS_KIT_CATALOG, then
 * the toolkit checkout this CLI was built from. A git spec
 * (`git+https://…/kit.git#v0.1.0`, `git+file:///…#main`) is shallow-cloned
 * into a cache, so teams pin a catalog by tag without a registry service.
 */
export async function openCatalog(spec?: string): Promise<OpenCatalog> {
  const source = spec ?? process.env.CLOUDS_KIT_CATALOG ?? defaultCatalogRoot();
  if (!source) {
    throw new KitError("No catalog found. Pass --catalog <dir|git+url#ref> or set CLOUDS_KIT_CATALOG.");
  }
  const root = isGitSpec(source) ? await cloneCatalog(source) : resolve(source);
  const path = join(root, "catalog", "catalog.json");
  if (!existsSync(path)) throw new KitError(`No catalog/catalog.json under ${root}`);
  return { root, source, catalog: await readJson(path, catalogSchema, "catalog/catalog.json") };
}

function defaultCatalogRoot(): string | undefined {
  // dist/clouds-kit.cjs → packages/kit/dist → toolkit root
  const candidate = resolve(__dirname, "..", "..", "..");
  return existsSync(join(candidate, "catalog", "catalog.json")) ? candidate : undefined;
}

async function cloneCatalog(spec: string): Promise<string> {
  const [url, ref = "main"] = spec.replace(/^git\+/, "").split("#") as [string, string?];
  if (!/^[\w./-]+$/.test(ref)) throw new KitError(`Invalid catalog ref: ${ref}`);
  const dir = join(
    process.env.CLOUDS_KIT_CACHE ?? join(homedir(), ".cache", "clouds-kit"),
    "catalogs",
    sha256(spec).slice(0, 16)
  );
  const git = (args: string[], cwd?: string) => execFileAsync("git", args, { cwd, timeout: 120_000 });
  try {
    if (existsSync(join(dir, ".git"))) {
      await git(["fetch", "--depth", "1", "origin", ref], dir);
      await git(["reset", "--hard", "FETCH_HEAD"], dir);
    } else {
      await mkdir(dir, { recursive: true });
      await git(["clone", "--depth", "1", "--branch", ref, "--", url, dir]);
    }
  } catch (error) {
    throw new KitError(`Could not fetch catalog ${spec}: ${(error as Error).message.split("\n")[0]}`);
  }
  return dir;
}

type VersionEntry = Catalog["modules"][number]["versions"][number];

function pickVersion(versions: VersionEntry[], wanted: string | undefined, label: string): VersionEntry {
  const sorted = [...versions].sort((a, b) => semver.rcompare(a.version, b.version));
  const found = wanted
    ? sorted.find((entry) => semver.satisfies(entry.version, wanted))
    : sorted.find((entry) => !semver.prerelease(entry.version)) ?? sorted[0];
  if (!found) {
    throw new KitError(`${label}: no version matches ${wanted ?? "latest"}`, [
      `available: ${sorted.map((entry) => entry.version).join(", ") || "none"}`,
    ]);
  }
  return found;
}

/** Read an artifact and verify its checksum against the catalog. */
export async function loadArtifact(open: OpenCatalog, entry: VersionEntry): Promise<{ artifact: Artifact; raw: string }> {
  const raw = await readFile(join(open.root, entry.artifact), "utf8").catch(() => {
    throw new KitError(`Artifact missing from catalog checkout: ${entry.artifact}`);
  });
  if (sha256(raw) !== entry.sha256) {
    throw new KitError(`Checksum mismatch for ${entry.artifact}`, [`expected ${entry.sha256}`, `actual   ${sha256(raw)}`]);
  }
  return { artifact: artifactSchema.parse(JSON.parse(raw)), raw };
}

export interface ResolvedModule {
  manifest: ModuleManifest;
  artifact: Artifact;
  entry: VersionEntry;
}

export async function resolveModule(open: OpenCatalog, id: string, version?: string): Promise<ResolvedModule> {
  const listed = open.catalog.modules.find((module) => module.id === id);
  if (!listed) {
    const capability = open.catalog.capabilities.find((cap) => cap.id === id);
    throw new KitError(
      `Unknown module: ${id}`,
      capability ? [`"${id}" is a capability. Pick an implementation: ${capability.modules.join(", ")}`] : []
    );
  }
  const entry = pickVersion(listed.versions, version, id);
  const { artifact } = await loadArtifact(open, entry);
  return { manifest: moduleManifest.parse(artifact.manifest), artifact, entry };
}

export async function resolveStarter(open: OpenCatalog, id: string, version?: string) {
  const listed = open.catalog.starters.find((starter) => starter.id === id);
  if (!listed) {
    throw new KitError(`Unknown starter: ${id}`, [`available: ${open.catalog.starters.map((s) => s.id).join(", ")}`]);
  }
  const entry = pickVersion(listed.versions, version, id);
  const { artifact } = await loadArtifact(open, entry);
  return { manifest: starterManifest.parse(artifact.manifest) as StarterManifest, artifact, entry };
}

export async function resolveSkill(open: OpenCatalog, id: string, version?: string) {
  const listed = open.catalog.skills.find((skill) => skill.id === id);
  if (!listed) throw new KitError(`Unknown skill: ${id}`);
  const entry = pickVersion(listed.versions, version, id);
  return { ...(await loadArtifact(open, entry)), entry, listed };
}

export function packageEntry(open: OpenCatalog, name: string, version: string) {
  const entry = open.catalog.packages.find((pkg) => pkg.name === name && pkg.version === version);
  if (!entry) throw new KitError(`Package ${name}@${version} is not in the catalog`);
  return entry;
}

export async function resolveBlueprint(open: OpenCatalog, id: string, version?: string) {
  const listed = open.catalog.blueprints.find((blueprint) => blueprint.id === id);
  if (!listed) {
    throw new KitError(`Unknown blueprint: ${id}`, [`available: ${open.catalog.blueprints.map((b) => b.id).join(", ") || "none"}`]);
  }
  const entry = pickVersion(listed.versions, version, id);
  const { artifact } = await loadArtifact(open, entry);
  return { manifest: blueprintManifest.parse(artifact.manifest), artifact, entry };
}
