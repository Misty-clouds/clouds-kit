import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { openCatalog, resolveModule } from "./catalog";
import { doctor } from "./commands";
import { applyInstall, planInstall, type InstallPlan } from "./install";
import { readLock, recover } from "./project";
import { release } from "./release";
import { sha256 } from "./util";

/**
 * End-to-end installer scenarios against a synthetic catalog and project.
 * No package manager runs here (install: false); the documents pilot proves
 * the same paths with real installs and real verification.
 */

let base: string;
let kit: string;
let app: string;
const quiet = () => {};

const write = async (path: string, content: string) => {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
};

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

const moduleDir = () => join(kit, "capabilities", "demo", "modules", "demo-nest");

async function writeModule(version: string, extra: Partial<Record<string, unknown>> = {}, files: Record<string, string> = {}) {
  const manifest = {
    schema: "cloudstech.module/v1",
    id: "demo-nest",
    capability: "demo",
    version,
    summary: "Demo module",
    framework: { id: "nestjs", range: ">=10.0.0 <12.0.0" },
    options: [{ key: "route", description: "route", default: "demo" }],
    dependencies: { "left-pad": "^1.3.0" },
    env: [{ name: "DEMO_TOKEN", required: true, secret: true, description: "Demo token" }],
    files: [
      { source: "lib.ts", target: "{{profile.paths.nestModules}}/demo/lib.ts", ownership: "generated" },
      { source: "config.ts", target: "{{profile.paths.nestModules}}/demo/config.ts", ownership: "generated" },
      { source: "owned.ts", target: "{{profile.paths.nestModules}}/demo/owned.ts", ownership: "scaffold" },
    ],
    patches: [{ kind: "nest-module-import", target: "src/app.module.ts", symbol: "DemoModule", from: "./demo/lib" }],
    migrations: [{ id: "demo-table", engine: "kysely", source: "m1.ts", dir: "{{profile.persistence.migrationsDir}}", name: "demo_table" }],
    verify: ["node-typescript"],
    provenance: { sources: [{ repository: "test", commit: "0000000", paths: ["x"] }] },
    ...extra,
  };
  await rm(moduleDir(), { recursive: true, force: true });
  await write(join(moduleDir(), "module.json"), JSON.stringify(manifest, null, 2));
  const defaults: Record<string, string> = {
    "lib.ts": "export class DemoModule {} // v{{module.version}} route {{options.route}}\n",
    "config.ts": "export const config = { owner: \"{{profile.tenancy.ownerKey}}\" };\n",
    "owned.ts": "// app-owned\n",
    "m1.ts": "// create {{options.route}} table\n",
  };
  for (const [path, content] of Object.entries({ ...defaults, ...files })) {
    await write(join(moduleDir(), "files", path), content);
  }
}

async function plan(kind: "add" | "upgrade", version?: string, sets: Record<string, string> = {}): Promise<InstallPlan> {
  const open = await openCatalog(kit);
  return planInstall({ root: app, open, resolved: await resolveModule(open, "demo-nest", version), kind, overrides: sets });
}

const apply = (p: InstallPlan) => applyInstall({ root: app, plan: p, install: false, log: quiet });

before(async () => {
  base = await mkdtemp(join(tmpdir(), "kit-test-"));
  kit = join(base, "kit");
  app = join(base, "app");
  await write(
    join(kit, "capabilities", "demo", "capability.json"),
    JSON.stringify({ schema: "cloudstech.capability/v1", id: "demo", summary: "Demo", contract: "demo/v1", status: "pilot" })
  );
  await writeModule("0.1.0");
  const report = await release(kit, { check: false });
  assert.deepEqual(report.errors, []);

  await write(
    join(app, "package.json"),
    JSON.stringify({ name: "app", dependencies: { "@nestjs/core": "^11.0.0", "@nestjs/common": "^11.0.0" } }, null, 2) + "\n"
  );
  await write(
    join(app, "src", "app.module.ts"),
    'import { Module } from "@nestjs/common";\nimport { Other } from "./other";\n\n@Module({\n  imports: [\n    Other,\n  ],\n})\nexport class AppModule {}\n'
  );
  await write(join(app, "migrations", "007_existing.ts"), "// existing\n");
  await write(
    join(app, ".cloudstech", "profile.json"),
    JSON.stringify({
      schema: "cloudstech.profile/v1",
      name: "app",
      tenancy: { mode: "single", ownerKey: "acme" },
      persistence: { engine: "kysely", migrationsDir: "migrations" },
    })
  );
});

after(() => rm(base, { recursive: true, force: true }));

describe("install lifecycle", () => {
  test("add: files, patch, migration numbering, dependencies, env, lock", async () => {
    const p = await plan("add");
    assert.deepEqual(p.blockers, []);
    await apply(p);
    assert.match(await readFile(join(app, "src/demo/config.ts"), "utf8"), /owner: "acme"/);
    const appModule = await readFile(join(app, "src/app.module.ts"), "utf8");
    assert.match(appModule, /import \{ Other \} from "\.\/other";\nimport \{ DemoModule \} from "\.\/demo\/lib";\n/);
    assert.match(appModule, /imports: \[\n    DemoModule,\n    Other,/);
    assert.ok(existsSync(join(app, "migrations/008_demo_table.ts")), "numbered after the newest migration");
    assert.equal(JSON.parse(await readFile(join(app, "package.json"), "utf8")).dependencies["left-pad"], "^1.3.0");
    assert.match(await readFile(join(app, ".env.example"), "utf8"), /^DEMO_TOKEN=$/m);
    const lock = await readLock(app);
    const entry = lock.modules["demo-nest"]!;
    assert.equal(entry.version, "0.1.0");
    assert.equal(entry.files.length, 3);
    assert.equal(entry.files[0]!.sha256, sha256(await readFile(join(app, entry.files[0]!.path))));
    assert.deepEqual(entry.migrations.map((m) => m.path), ["migrations/008_demo_table.ts"]);
  });

  test("repeat add is a no-op", async () => {
    const before = await snapshot(app);
    const p = await plan("add");
    assert.equal(p.kind, "repair");
    assert.ok(p.noop, JSON.stringify(p.files.map((f) => f.action)));
    assert.deepEqual(await snapshot(app), before);
  });

  test("repair restores deleted generated files and keeps edits", async () => {
    await rm(join(app, "src/demo/lib.ts"));
    await writeFile(join(app, "src/demo/config.ts"), "// edited by the app\n");
    const p = await plan("add");
    assert.deepEqual(
      p.files.map((f) => [f.path, f.action]),
      [
        ["src/demo/lib.ts", "restore"],
        ["src/demo/config.ts", "keep-edited"],
        ["src/demo/owned.ts", "keep-scaffold"],
      ]
    );
    await apply(p);
    assert.ok(existsSync(join(app, "src/demo/lib.ts")));
    assert.equal(await readFile(join(app, "src/demo/config.ts"), "utf8"), "// edited by the app\n");
    const findings = (await doctor({ root: app, verify: false, log: quiet })).findings;
    assert.ok(findings.some((f) => f.level === "warn" && f.message.includes("config.ts edited")));
  });

  test("a failing step rolls the project back byte-for-byte", async () => {
    await rm(join(app, "src/demo/lib.ts"));
    await writeFile(join(app, "package.json"), (await readFile(join(app, "package.json"), "utf8")).replace("left-pad", "left-pad-x"));
    const before = await snapshot(app);
    process.env.CLOUDS_KIT_TEST_FAIL_AT = "2";
    try {
      await assert.rejects(apply(await plan("add")), /rolled back/);
    } finally {
      delete process.env.CLOUDS_KIT_TEST_FAIL_AT;
    }
    assert.deepEqual(await snapshot(app), before);
    await writeFile(join(app, "package.json"), (await readFile(join(app, "package.json"), "utf8")).replace("left-pad-x", "left-pad"));
    await apply(await plan("add"));
  });

  test("a crashed operation blocks later commands until recovered", async () => {
    await rm(join(app, "src/demo/lib.ts"));
    const before = await snapshot(app);
    const result = spawnSync(process.execPath, ["--import", "tsx", join(__dirname, "cli.ts"), "kit", "add", "demo-nest", "--no-install", "--catalog", kit, "--cwd", app], {
      env: { ...process.env, CLOUDS_KIT_TEST_CRASH_AT: "2" },
      encoding: "utf8",
    });
    assert.equal(result.status, 137, result.stderr);
    assert.ok(existsSync(join(app, ".cloudstech/journal.json")));
    await assert.rejects(plan("add").then(apply), /did not finish/);
    const blocked = spawnSync(process.execPath, ["--import", "tsx", join(__dirname, "cli.ts"), "kit", "add", "demo-nest", "--catalog", kit, "--cwd", app], { encoding: "utf8" });
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /kit recover/);
    const restored = await recover(app);
    assert.ok(restored && restored.length > 0);
    assert.deepEqual(await snapshot(app), before);
    await apply(await plan("add"));
  });
});

describe("compatibility", () => {
  test("incompatible dependency, framework, unknown option and missing profile values are blockers", async () => {
    const pkgPath = join(app, "package.json");
    const original = await readFile(pkgPath, "utf8");
    try {
      const pkg = JSON.parse(original);
      pkg.dependencies["left-pad"] = "^0.0.9";
      pkg.dependencies["@nestjs/core"] = "^9.4.0";
      await writeFile(pkgPath, JSON.stringify(pkg));
      // Pretend it is not installed so `add` evaluates compatibility from scratch.
      const lockPath = join(app, ".cloudstech/kit.lock.json");
      const lock = await readFile(lockPath, "utf8");
      await rm(lockPath);
      try {
        const p = await plan("add", undefined, { nope: "1" });
        assert.ok(p.blockers.some((b) => b.includes("unknown option nope")), p.blockers.join("\n"));
        const q = await plan("add");
        assert.ok(q.blockers.some((b) => b.includes("requires nestjs >=10.0.0 <12.0.0; found 9.4.0")), q.blockers.join("\n"));
        assert.ok(q.blockers.some((b) => b.includes("dependency left-pad: project has ^0.0.9")), q.blockers.join("\n"));
        await assert.rejects(apply(q), /Cannot install/);
      } finally {
        await writeFile(lockPath, lock);
      }
    } finally {
      await writeFile(pkgPath, original);
    }
  });

  test("assertions block unsupported option combinations", async () => {
    // Released into a separate catalog so the main one keeps a clean version history.
    const other = await mkdtemp(join(tmpdir(), "kit-assert-"));
    const lockPath = join(app, ".cloudstech/kit.lock.json");
    const lock = await readFile(lockPath, "utf8");
    const previousKit = kit;
    try {
      kit = other;
      await write(join(kit, "capabilities", "demo", "capability.json"), await readFile(join(previousKit, "capabilities", "demo", "capability.json"), "utf8"));
      await writeModule("0.1.0", {
        assertions: [{ when: "profile.persistence.engine=kysely", check: "options.route!=demo", message: "route must change for kysely" }],
      });
      assert.deepEqual((await release(kit, { check: false })).errors, []);
      // Without a lock the installed files are foreign to this catalog: that is a blocker too.
      await rm(lockPath);
      assert.deepEqual((await plan("add")).blockers, ["route must change for kysely"]);
      const foreign = (await plan("add", undefined, { route: "files" })).blockers;
      assert.ok(!foreign.includes("route must change for kysely"));
      assert.ok(foreign.some((b) => b.startsWith("src/demo/lib.ts already exists and was not written by the toolkit")), foreign.join("\n"));
    } finally {
      kit = previousKit;
      await writeFile(lockPath, lock);
      await rm(other, { recursive: true, force: true });
    }
  });
});

describe("release and upgrade", () => {
  test("a released version is immutable", async () => {
    await writeModule("0.1.0", {}, { "lib.ts": "export class DemoModule {} // changed\n" });
    const report = await release(kit, { check: false });
    assert.ok(report.errors.some((e) => e.includes("demo-nest@0.1.0: source differs")), report.errors.join("\n"));
    assert.ok((await release(kit, { check: true })).errors.length > 0);
    await writeModule("0.1.0");
    assert.deepEqual((await release(kit, { check: true })).errors, []);
  });

  test("upgrade replaces unedited files, reports edited ones, adds new migrations", async () => {
    await writeModule(
      "0.2.0",
      {
        files: [
          { source: "lib.ts", target: "{{profile.paths.nestModules}}/demo/lib.ts", ownership: "generated" },
          { source: "config.ts", target: "{{profile.paths.nestModules}}/demo/config.ts", ownership: "generated" },
          { source: "owned.ts", target: "{{profile.paths.nestModules}}/demo/owned.ts", ownership: "scaffold" },
          { source: "extra.ts", target: "{{profile.paths.nestModules}}/demo/extra.ts", ownership: "generated" },
        ],
        migrations: [
          { id: "demo-table", engine: "kysely", source: "m1.ts", dir: "{{profile.persistence.migrationsDir}}", name: "demo_table" },
          { id: "demo-index", engine: "kysely", source: "m2.ts", dir: "{{profile.persistence.migrationsDir}}", name: "demo_index" },
        ],
        upgrades: [{ from: "0.1.x", notes: "adds extra.ts and an index" }],
      },
      {
        "config.ts": "export const config = { owner: \"{{profile.tenancy.ownerKey}}\", v: 2 };\n",
        "owned.ts": "// app-owned v2\n",
        "extra.ts": "export const extra = true;\n",
        "m2.ts": "// index\n",
      }
    );
    assert.deepEqual((await release(kit, { check: false })).errors, []);
    const open = await openCatalog(kit);
    assert.deepEqual(open.catalog.modules[0]!.versions.map((v) => v.version), ["0.2.0", "0.1.0"]);

    // config.ts is still edited from the repair scenario.
    const p = await plan("upgrade");
    assert.deepEqual(p.blockers, []);
    assert.deepEqual(
      Object.fromEntries(p.files.map((f) => [f.path, f.action])),
      {
        "src/demo/lib.ts": "update",
        "src/demo/config.ts": "conflict",
        "src/demo/owned.ts": "keep-scaffold",
        "src/demo/extra.ts": "create",
      }
    );
    assert.deepEqual(p.migrations.map((m) => [m.id, m.action, m.path]), [
      ["demo-table", "exists", "migrations/008_demo_table.ts"],
      ["demo-index", "create", "migrations/009_demo_index.ts"],
    ]);
    await apply(p);
    assert.match(await readFile(join(app, "src/demo/lib.ts"), "utf8"), /v0\.2\.0/);
    assert.equal(await readFile(join(app, "src/demo/config.ts"), "utf8"), "// edited by the app\n");
    assert.match(await readFile(join(app, "src/demo/config.ts.kit-new"), "utf8"), /v: 2/);
    assert.equal(await readFile(join(app, "src/demo/owned.ts"), "utf8"), "// app-owned\n");
    const lock = await readLock(app);
    assert.equal(lock.modules["demo-nest"]!.version, "0.2.0");
    assert.equal(lock.modules["demo-nest"]!.migrations.length, 2);
    const findings = (await doctor({ root: app, verify: false, log: quiet })).findings;
    assert.ok(findings.some((f) => f.message.includes("unresolved upgrade conflict")));
    assert.ok((await plan("upgrade")).blockers.some((b) => b.includes("already at or above")));
  });

  test("an upgrade without a declared path is blocked", async () => {
    await writeModule("0.3.0", { upgrades: [{ from: "0.1.x", notes: "only from 0.1" }] });
    assert.deepEqual((await release(kit, { check: false })).errors, []);
    const p = await plan("upgrade");
    assert.ok(p.blockers.some((b) => b.includes("declares no upgrade path from 0.2.0")), p.blockers.join("\n"));
  });
});
