import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { ZodType } from "zod";

declare const KIT_VERSION: string | undefined;
export const toolkitVersion: string = typeof KIT_VERSION === "string" ? KIT_VERSION : "0.1.0-dev";

export class KitError extends Error {
  constructor(
    message: string,
    readonly details: string[] = []
  ) {
    super(message);
    this.name = "KitError";
  }
}

export function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

/** JSON with sorted keys, two-space indent and a trailing newline: stable hashes and diffs. */
export function stableJson(value: unknown): string {
  const sort = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sort);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.keys(input as Record<string, unknown>)
          .sort()
          .map((key) => [key, sort((input as Record<string, unknown>)[key])])
      );
    }
    return input;
  };
  return JSON.stringify(sort(value), null, 2) + "\n";
}

export async function readJson<T>(path: string, schema: ZodType<T>, label = path): Promise<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new KitError(`Cannot read ${label}: ${(error as Error).message}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new KitError(
      `${label} is invalid`,
      parsed.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    );
  }
  return parsed.data;
}

export function toPosix(path: string): string {
  return path.split(sep).join("/");
}

/**
 * Resolve a manifest/profile path against a root. Paths may climb out of an
 * app directory (a monorepo keeps migrations in packages/db), but never out of
 * `boundary` — the enclosing workspace or repository.
 */
export function resolveInside(root: string, path: string, boundary: string): string {
  if (isAbsolute(path)) throw new KitError(`Absolute paths are not allowed: ${path}`);
  const resolved = resolve(root, path);
  const fromBoundary = relative(boundary, resolved);
  if (fromBoundary.startsWith("..") || isAbsolute(fromBoundary)) {
    throw new KitError(`Path escapes the workspace: ${path}`);
  }
  return resolved;
}

/** The nearest ancestor (inclusive) containing one of the markers, or undefined. */
export function findUp(start: string, markers: string[]): string | undefined {
  let current = resolve(start);
  for (;;) {
    if (markers.some((marker) => existsSync(join(current, marker)))) return current;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export function getPath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object" && key in (value as Record<string, unknown>)) {
      return (value as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

export function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split(".");
  let cursor = target;
  for (const key of keys.slice(0, -1)) {
    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[keys[keys.length - 1]!] = value;
}
