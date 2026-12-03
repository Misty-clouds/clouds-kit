import { strict as assert } from "node:assert";
import { readFile, readdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { openCatalog, type OpenCatalog } from "./catalog";
import { createFromStarter } from "./commands";
import { readProfile } from "./project";

/**
 * Every released starter renders from the real catalog with its default
 * profile, leaves no template syntax behind, and carries `--set` profile
 * values into its files (M2). No package manager runs here;
 * scripts/pilot-starters.sh installs, verifies and adds modules for real.
 */

const repoRoot = join(__dirname, "..", "..", "..");
let open: OpenCatalog;
let base: string;

async function files(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  async function walk(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else out[relative(root, path)] = await readFile(path, "utf8");
    }
  }
  await walk(root);
  return out;
}

before(async () => {
  open = await openCatalog(repoRoot);
  base = await mkdtemp(join(tmpdir(), "kit-starters-"));
});
after(() => rm(base, { recursive: true, force: true }));

const create = (starter: string, dir: string, sets: Record<string, string> = {}) =>
  createFromStarter({ open, starter, dir: join(base, dir), sets, install: false, log: () => {} });

describe("starters", () => {
  test("every released starter renders completely with its default profile", async () => {
    assert.deepEqual(open.catalog.starters.map((s) => s.id).sort(), ["flutter-app", "nestjs-api", "nextjs-web"]);
    for (const { id } of open.catalog.starters) {
      const { root } = await create(id, `default-${id}`);
      for (const [path, content] of Object.entries(await files(root))) {
        assert.doesNotMatch(content, /\{\{\s*(app|starter|profile)\./, `${id}: unrendered template value in ${path}`);
      }
    }
  });

  test("nestjs-api: --set server.port and corsOriginsEnv reach config, tests and .env.example", async () => {
    const { root } = await create("nestjs-api", "shop-api", { "server.port": "4100", "server.corsOriginsEnv": "WEB_ORIGINS" });
    const out = await files(root);
    assert.match(out["src/config.ts"]!, /env\.PORT \?\? "4100"/);
    assert.match(out["src/config.ts"]!, /env\.WEB_ORIGINS/);
    assert.match(out["test/config.test.ts"]!, /port: 4100/);
    assert.match(out[".env.example"]!, /^PORT=4100$/m);
    assert.match(out[".env.example"]!, /^WEB_ORIGINS=$/m);
    assert.equal((await readProfile(root)).server?.port, 4100);
  });

  test("nextjs-web: port and API base variable come from the profile", async () => {
    const { root } = await create("nextjs-web", "shop-web", { "server.port": "4200", "web.apiBaseEnv": "NEXT_PUBLIC_SHOP_API" });
    const out = await files(root);
    assert.match(out["package.json"]!, /"dev": "next dev --port 4200"/);
    assert.match(out["lib/config.ts"]!, /process\.env\.NEXT_PUBLIC_SHOP_API\)/);
    assert.match(out[".env.example"]!, /^NEXT_PUBLIC_SHOP_API=/m);
    assert.ok(out[".gitignore"]);
  });

  test("flutter-app: Dart package name and --dart-define name come from the app and profile", async () => {
    const { root } = await create("flutter-app", "shop-mobile", { "flutter.apiBaseDefine": "SHOP_API" });
    const out = await files(root);
    assert.match(out["pubspec.yaml"]!, /^name: shop_mobile$/m);
    assert.match(out["test/app_shell_test.dart"]!, /package:shop_mobile\/app\/app_shell\.dart/);
    assert.match(out["lib/config.dart"]!, /String\.fromEnvironment\('SHOP_API'\)/);
    const profile = await readProfile(root);
    assert.deepEqual(profile.flutter, { package: "shop_mobile", stateManagement: "none", apiBaseDefine: "SHOP_API" });
  });
});
