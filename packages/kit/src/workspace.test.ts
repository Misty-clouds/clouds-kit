import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, describe, test } from "node:test";
import { release } from "./release";
import { projectLock, projectManifest } from "./schema";
import { sha256 } from "./util";

/**
 * Project-level scenarios (ROADMAP M1) through the real CLI entry point,
 * against a synthetic catalog and a three-app repository. No package manager
 * runs (--no-install); scripts/pilot-project.sh proves the same flow with
 * real NestJS, Next.js and Flutter apps and real verification.
 */

/** The child runs in the temporary project, so tsx is loaded by absolute URL, not resolved from its cwd. */
const TSX = pathToFileURL(join(dirname(require.resolve("tsx/package.json")), "dist", "loader.mjs")).href;

let base: string;
let kit: string;
let proj: string;

const write = async (path: string, content: string) => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
};

function cli(args: string[], options: { cwd?: string; env?: Record<string, string> } = {}) {
  const result = spawnSync(process.execPath, ["--import", TSX, join(__dirname, "cli.ts"), ...args, "--catalog", kit], {
    cwd: options.cwd ?? proj,
    env: { ...process.env, ...options.env },
    encoding: "utf8",
  });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

/** Every file below the project, by relative path → hash (node_modules included). */
async function snapshot(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  async function walk(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else out[relative(root, path)] = sha256(await readFile(path));
    }
  }
  await walk(root);
  return out;
}

async function writeModule(id: string, framework: { id: string; range: string }, files: Record<string, string>) {
  const dir = join(kit, "capabilities", "demo", "modules", id);
  await write(
    join(dir, "module.json"),
    JSON.stringify(
      {
        schema: "cloudstech.module/v1",
        id,
        capability: "demo",
        version: "0.1.0",
        summary: `Demo for ${framework.id}`,
        framework,
        files: Object.keys(files).map((target) => ({ source: target.split("/").pop(), target, ownership: "generated" })),
        verify: ["node-typescript"],
        provenance: { sources: [{ repository: "test", commit: "0000000", paths: ["x"] }] },
      },
      null,
      2
    )
  );
  for (const [target, content] of Object.entries(files)) await write(join(dir, "files", target.split("/").pop()!), content);
}

const profile = (name: string) =>
  JSON.stringify({ schema: "cloudstech.profile/v1", name, tenancy: { mode: "single", ownerKey: "acme" }, persistence: { engine: "none" }, web: { transport: "fetch" } });

before(async () => {
  base = await mkdtemp(join(tmpdir(), "kit-project-"));
  kit = join(base, "kit");
  proj = join(base, "lamat");
  await write(
    join(kit, "capabilities", "demo", "capability.json"),
    JSON.stringify({ schema: "cloudstech.capability/v1", id: "demo", summary: "Demo", contract: "demo/v1", status: "pilot" })
  );
  await writeModule("demo-nest", { id: "nestjs", range: ">=10.0.0 <12.0.0" }, { "src/demo/demo.ts": "export const demo = 1;\n", "src/demo/extra.ts": "export const extra = 1;\n" });
  await writeModule("demo-next", { id: "nextjs", range: ">=14.0.0 <17.0.0" }, { "lib/demo/client.ts": "export const client = 1;\n", "lib/demo/extra.ts": "export const extra = 1;\n" });
  assert.deepEqual((await release(kit, { check: false })).errors, []);

  await write(join(proj, "package.json"), JSON.stringify({ name: "lamat", private: true }) + "\n");
  await write(join(proj, "apps/api/package.json"), JSON.stringify({ name: "api", dependencies: { "@nestjs/core": "^11.0.0", express: "^5.0.0" } }) + "\n");
  await write(join(proj, "apps/api/.cloudstech/profile.json"), profile("api"));
  await write(join(proj, "apps/web/package.json"), JSON.stringify({ name: "web", dependencies: { next: "^15.0.0", react: "^19.0.0" } }) + "\n");
  await write(join(proj, "apps/web/.cloudstech/profile.json"), profile("web"));
  await write(join(proj, "apps/mobile/pubspec.yaml"), "name: mobile\nenvironment:\n  sdk: ^3.5.0\ndependencies:\n  flutter:\n    sdk: flutter\n");
  await write(join(proj, "apps/mobile/example/pubspec.yaml"), "name: example\ndependencies:\n  flutter:\n    sdk: flutter\n");
  await write(join(proj, "packages/tools/package.json"), JSON.stringify({ name: "tools", dependencies: { zod: "^4.0.0" } }) + "\n");
  await write(join(proj, "node_modules/next/package.json"), JSON.stringify({ name: "next", dependencies: { react: "^19.0.0" } }) + "\n");
});

after(() => rm(base, { recursive: true, force: true }));

const readProject = async () => projectManifest.parse(JSON.parse(await readFile(join(proj, ".cloudstech/project.json"), "utf8")));
const readProjectLockFile = async () => projectLock.parse(JSON.parse(await readFile(join(proj, ".cloudstech/project.lock.json"), "utf8")));

describe("project records and app targeting", () => {
  test("project init discovers apps by framework, never descends into an app, and writes both records", async () => {
    const r = cli(["project", "init"]);
    assert.equal(r.status, 0, r.err);
    const manifest = await readProject();
    assert.deepEqual(manifest.apps, {
      api: { role: "backend", path: "apps/api", framework: "nestjs" },
      mobile: { role: "mobile", path: "apps/mobile", framework: "flutter" },
      web: { role: "web", path: "apps/web", framework: "nextjs" },
    });
    assert.equal(manifest.name, "lamat");
    assert.match(r.out, /profile init --cwd apps\/mobile --set tenancy\.mode=single\|organization/);
    const lock = await readProjectLockFile();
    assert.equal(lock.apps.api!.lock, "apps/api/.cloudstech/kit.lock.json");
    assert.deepEqual(lock.contracts, {});
    assert.ok(!existsSync(join(proj, ".cloudstech/journal.json")));
    assert.match(cli(["project", "init"]).err, /already exists/);
  });

  test("explicit --app selection is validated", () => {
    const bad = cli(["project", "init", "--force", "--app", "tools=packages/tools"]);
    assert.equal(bad.status, 1);
    assert.match(bad.err, /no supported framework/);
    assert.match(cli(["project", "init", "--force", "--app", "x=../elsewhere"]).err, /below the project root/);
  });

  test("a command at the project root without --target asks for an app", () => {
    const r = cli(["kit", "add", "demo", "--no-install"]);
    assert.equal(r.status, 1);
    assert.match(r.err, /project root: choose an app with --target/);
  });

  test("kit add <capability> --target resolves each app's framework module and updates the project lock", async () => {
    const api = cli(["kit", "add", "demo", "--target", "api", "--no-install"]);
    assert.equal(api.status, 0, api.err);
    assert.match(api.out, /demo → demo-nest \(nestjs, api\)/);
    assert.ok(existsSync(join(proj, "apps/api/src/demo/demo.ts")));
    const web = cli(["kit", "add", "demo", "--target", "apps/web", "--no-install"]);
    assert.equal(web.status, 0, web.err);
    assert.ok(existsSync(join(proj, "apps/web/lib/demo/client.ts")));
    assert.deepEqual((await readProjectLockFile()).contracts, {
      "demo/v1": { provider: "api", consumers: ["web"], implementations: { api: "demo-nest@0.1.0", web: "demo-next@0.1.0" } },
    });
    assert.ok(!existsSync(join(proj, ".cloudstech/journal.json")));
    assert.ok(!existsSync(join(proj, "apps/api/.cloudstech/journal.json")));
  });

  test("no implementation for the target's framework is a blocker; --module must implement the capability", () => {
    const r = cli(["kit", "add", "demo", "--target", "mobile", "--no-install"]);
    assert.equal(r.status, 1);
    assert.match(r.err, /No demo implementation for flutter in mobile/);
    assert.match(r.err, /demo-nest \(nestjs\), demo-next \(nextjs\)/);
    assert.match(cli(["kit", "add", "demo", "--target", "api", "--module", "nope"]).err, /nope does not implement demo/);
    assert.match(cli(["kit", "add", "demo", "--target", "nowhere"]).err, /No app "nowhere"/);
  });

  test("repeating an add is a no-op for the whole project", async () => {
    const before = await snapshot(proj);
    const r = cli(["kit", "add", "demo", "--target", "apps/api", "--no-install"]);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /Nothing to change/);
    assert.deepEqual(await snapshot(proj), before);
  });

  test("an injected failure rolls every touched path back, including the project lock", async () => {
    await rm(join(proj, "apps/web/lib/demo/client.ts"));
    await rm(join(proj, ".cloudstech/project.lock.json"));
    const before = await snapshot(proj);
    const r = cli(["kit", "add", "demo", "--target", "web", "--no-install"], { env: { CLOUDS_KIT_TEST_FAIL_AT: "3" } });
    assert.equal(r.status, 1);
    assert.match(r.err, /rolled back/);
    assert.deepEqual(await snapshot(proj), before);
  });

  test("a crash leaves one project-root journal; both levels refuse; recover at the root restores", async () => {
    const before = await snapshot(proj);
    const crash = cli(["kit", "add", "demo", "--target", "web", "--no-install"], { env: { CLOUDS_KIT_TEST_CRASH_AT: "2" } });
    assert.equal(crash.status, 137, crash.err);
    assert.ok(existsSync(join(proj, ".cloudstech/journal.json")), "journal at the project root");
    assert.ok(!existsSync(join(proj, "apps/web/.cloudstech/journal.json")), "no app-level journal");

    const fromApp = cli(["kit", "add", "demo-nest", "--no-install"], { cwd: join(proj, "apps/api") });
    assert.equal(fromApp.status, 1);
    assert.match(fromApp.err, /did not finish/);
    assert.match(cli(["skills", "install"], { cwd: join(proj, "apps/api") }).err, /did not finish/);
    assert.match(cli(["project", "sync"]).err, /did not finish/);
    const doc = cli(["doctor"]);
    assert.equal(doc.status, 1);
    assert.match(doc.out, /did not finish/);

    const rec = cli(["kit", "recover"], { cwd: join(proj, "apps/api") });
    assert.equal(rec.status, 0, rec.err);
    assert.match(rec.out, /Restored \d+ path\(s\)/);
    assert.deepEqual(await snapshot(proj), before);
  });

  test("an app-level crash is restored by recover at the project root", async () => {
    const before = await snapshot(proj);
    // Not listed in project.json → an app-level journal.
    await write(join(proj, "apps/other/package.json"), JSON.stringify({ name: "other", dependencies: { "@nestjs/core": "^11.0.0" } }) + "\n");
    await write(join(proj, "apps/other/.cloudstech/profile.json"), profile("other"));
    const withOther = await snapshot(proj);
    const crash = cli(["kit", "add", "demo", "--target", "apps/other", "--no-install"], { env: { CLOUDS_KIT_TEST_CRASH_AT: "2" } });
    assert.equal(crash.status, 137, crash.err);
    assert.ok(existsSync(join(proj, "apps/other/.cloudstech/journal.json")));
    // The root recover restores the apps project.json lists; an unlisted app is recovered from inside it.
    assert.equal(cli(["kit", "recover"], { cwd: join(proj, "apps/other") }).status, 0);
    assert.deepEqual(await snapshot(proj), withOther);
    await rm(join(proj, "apps/other"), { recursive: true });
    assert.deepEqual(await snapshot(proj), before);
  });

  test("doctor at the root reconciles project.json, the project lock and every app", async () => {
    const add = cli(["kit", "add", "demo", "--target", "web", "--no-install"]);
    assert.equal(add.status, 0, add.err);
    let doc = cli(["doctor"]);
    assert.equal(doc.status, 0, doc.out + doc.err);
    assert.match(doc.out, /✓ project lamat: api \(nestjs\), mobile \(flutter\), web \(nextjs\)/);
    assert.match(doc.out, /✓ \[api\] demo-nest@0\.1\.0/);
    assert.match(doc.out, /! mobile: no profile yet/);
    assert.match(doc.out, /✓ \.cloudstech\/project\.lock\.json matches/);

    const manifest = JSON.parse(await readFile(join(proj, ".cloudstech/project.json"), "utf8"));
    manifest.apps.web.framework = "react";
    await writeFile(join(proj, ".cloudstech/project.json"), JSON.stringify(manifest));
    doc = cli(["doctor"]);
    assert.equal(doc.status, 1);
    assert.match(doc.out, /web: project\.json says react; apps\/web looks like nextjs/);
    assert.match(doc.out, /project\.lock\.json is out of date \(apps\) — run `clouds-kit project sync`/);
    manifest.apps.web.framework = "nextjs";
    await writeFile(join(proj, ".cloudstech/project.json"), JSON.stringify(manifest));

    await rm(join(proj, ".cloudstech/project.lock.json"));
    assert.match(cli(["doctor"]).out, /no \.cloudstech\/project\.lock\.json/);
    assert.equal(cli(["project", "sync"]).status, 0);
    assert.match(cli(["project", "show"]).out, /contract demo\/v1: provider api; api demo-nest@0\.1\.0, web demo-next@0\.1\.0/);
    assert.equal(cli(["doctor"]).status, 0);
  });

  test("upgrade <capability> resolves the installed module; skills install --target is deprecated", () => {
    const up = cli(["kit", "upgrade", "demo", "--target", "api", "--no-install"]);
    assert.match(up.out, /demo → demo-nest \(installed in api\)/);
    assert.match(cli(["kit", "upgrade", "demo", "--target", "apps/mobile"]).err, /demo is not installed in mobile/);
    assert.match(cli(["skills", "install", "--target", "x"], { cwd: join(proj, "apps/api") }).err, /--target is deprecated: use --dir/);
  });
});
