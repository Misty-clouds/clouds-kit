import { strict as assert } from "node:assert";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { createFromBlueprint, resolveSelection, type BlueprintSelection } from "./blueprint";
import { openCatalog, resolveBlueprint, type OpenCatalog } from "./catalog";
import { compareContracts } from "./contracts";
import { Journal, recover } from "./project";
import { checkBlueprint, type KnownAssets } from "./release";
import type { BlueprintManifest } from "./schema";
import { KitError } from "./util";

/**
 * M3 engine checks that need no package manager: selection rules, release pin
 * checks, contract comparison, journal directory cleanup, and the blueprint
 * transaction (dry run, blockers before any write, injected failure).
 * scripts/pilot-blueprint.sh installs, verifies and runs the generated projects.
 */

const repoRoot = join(__dirname, "..", "..", "..");
let open: OpenCatalog;
let bp: BlueprintManifest;
let base: string;

before(async () => {
  open = await openCatalog(repoRoot);
  bp = (await resolveBlueprint(open, "documents-app")).manifest;
  base = await mkdtemp(join(tmpdir(), "kit-blueprint-"));
});
after(() => rm(base, { recursive: true, force: true }));

const selection = (over: Partial<BlueprintSelection> = {}): BlueprintSelection => ({ roles: {}, with: [], without: [], yes: false, ...over });

const create = (dir: string, over: Partial<BlueprintSelection>, extra: { dryRun?: boolean } = {}) =>
  createFromBlueprint({
    open,
    blueprint: "documents-app",
    name: dir,
    dir: join(base, dir),
    selection: selection(over),
    sets: {},
    examples: true,
    install: false,
    dryRun: extra.dryRun ?? false,
    log: () => {},
  });

/** Match against the message and the details, where blockers are listed. */
const fullText = (pattern: RegExp) => (error: KitError) => (assert.match([error.message, ...(error.details ?? [])].join("\n"), pattern), true);

async function tree(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    out.push(path);
    if (entry.isDirectory()) out.push(...(await tree(path)));
  }
  return out.sort();
}

describe("selections", () => {
  test("without a terminal, a missing app choice fails and lists the flags", async () => {
    await assert.rejects(resolveSelection(bp, selection()), (error: KitError) => {
      assert.match(error.message, /choose every app/);
      const details = error.details.join("\n");
      for (const flag of ["--backend nestjs", "--web nextjs|none", "--mobile flutter|none", "or --yes"]) assert.ok(details.includes(flag), flag);
      return true;
    });
  });

  test("--yes takes the defaults; flags win over them; prompts fill the rest", async () => {
    assert.deepEqual((await resolveSelection(bp, selection({ yes: true }))).apps, { api: "nestjs", web: "nextjs", mobile: "flutter" });
    assert.deepEqual((await resolveSelection(bp, selection({ yes: true, roles: { web: "none" } }))).apps, { api: "nestjs", web: "none", mobile: "flutter" });
    const asked: string[] = [];
    const notes: string[] = [];
    const answers = ["bogus", "n", ""];
    const chosen = await resolveSelection(bp, selection(), { ask: async (q) => (asked.push(q), answers.shift() ?? ""), note: (line) => notes.push(line) });
    assert.deepEqual(chosen.apps, { api: "nestjs", web: "none", mobile: "flutter" });
    assert.equal(asked.length, 3, "an invalid answer is asked again; the required single-choice api is not asked");
    assert.ok(notes.some((n) => n.includes("api (backend): nestjs (required)")), notes.join("\n"));
    assert.ok(notes.some((n) => n.includes("Answer y or n.")), notes.join("\n"));
    assert.ok(notes.some((n) => n.includes("--web nextjs|none --mobile flutter|none, or --yes")), notes.join("\n"));
    // An optional app with one framework is a yes/no question; Enter takes the default (capitalised).
    assert.equal(asked[0], "  Add a web app (nextjs)? [Y/n]: ");
    assert.equal(asked[2], "  Add a mobile app (flutter)? [Y/n]: ");
    assert.ok(notes.some((n) => n.includes("→ mobile: flutter, in apps/mobile")), notes.join("\n"));
  });

  test("yes/no answers: y, yes and the framework add the app; n, no and none skip it; default off is y/N", async () => {
    const offByDefault = structuredClone(bp);
    offByDefault.apps.mobile!.default = "none";
    for (const [answer, expected] of [["y", "flutter"], ["YES", "flutter"], ["flutter", "flutter"], ["no", "none"], ["none", "none"], ["", "none"]] as const) {
      const asked: string[] = [];
      const answers = ["", answer];
      const chosen = await resolveSelection(offByDefault, selection(), { ask: async (q) => (asked.push(q), answers.shift() ?? "") });
      assert.equal(chosen.apps.mobile, expected, `answer "${answer}"`);
      assert.equal(asked[1], "  Add a mobile app (flutter)? [y/N]: ");
    }
  });

  test("a role the blueprint does not have is refused", async () => {
    const noMobile = structuredClone(bp);
    delete (noMobile.apps as Record<string, unknown>).mobile;
    await assert.rejects(resolveSelection(noMobile, selection({ roles: { mobile: "flutter" } })), /has no mobile app/);
  });
});

describe("release checks", () => {
  const known = (): KnownAssets => ({
    modules: new Map([
      ["documents-nestjs", new Map([["0.2.0", { framework: "nestjs", capability: "documents" }]])],
      ["documents-next", new Map([["0.2.0", { framework: "nextjs", capability: "documents" }]])],
      ["documents-flutter", new Map([["0.1.1", { framework: "flutter", capability: "documents" }]])],
    ]),
    starters: new Map([
      ["nestjs-api", new Map([["0.3.0", { framework: "nestjs" }]])],
      ["nextjs-web", new Map([["0.1.0", { framework: "nextjs" }]])],
      ["flutter-app", new Map([["0.2.0", { framework: "flutter" }]])],
    ]),
    capabilities: new Map([["documents", "documents.http/v1"]]),
  });
  const files = async () => (await resolveBlueprint(open, "documents-app")).artifact.files;

  test("the released documents-app passes", async () => {
    assert.deepEqual(checkBlueprint(bp, known(), await files()), []);
  });

  test("planned or illustrative status, unreleased pins and mismatches are refused", async () => {
    const broken = structuredClone(bp);
    broken.status = "planned";
    broken.apps.web!.choices[0]!.status = "planned";
    broken.apps.web!.choices[0]!.modules.documents = "documents-next@0.9.0";
    broken.apps.mobile!.choices[0]!.starter = "nextjs-web@0.1.0";
    broken.apps.api!.choices[0]!.modules.documents = "documents-next@0.2.0";
    const problems = checkBlueprint(broken, known(), await files()).join("\n");
    assert.match(problems, /status is planned/);
    assert.match(problems, /apps\.web nextjs is planned/);
    assert.match(problems, /documents-next@0\.9\.0, which is not released/);
    assert.match(problems, /starter nextjs-web@0\.1\.0, which is nextjs/);
    assert.match(problems, /module documents-next@0\.2\.0, which is nextjs/);
    const illustrative = { ...structuredClone(bp), status: "illustrative" as const };
    assert.match(checkBlueprint(illustrative, known(), await files()).join("\n"), /status is illustrative/);
  });

  test("a missing example template and an id taken by a starter are refused", async () => {
    const { ["web/documents-page.tsx"]: _gone, ...rest } = await files();
    const k = known();
    k.starters.set("documents-app", new Map());
    const problems = checkBlueprint(bp, k, rest).join("\n");
    assert.match(problems, /missing files\/web\/documents-page\.tsx/);
    assert.match(problems, /already used by a starter or module/);
  });
});

describe("contract compatibility", () => {
  const contracts = {
    "documents.http/v1": { provider: "api", consumers: ["web"], implementations: { api: "documents-nestjs@0.2.0", web: "documents-next@0.1.0" } },
  };
  test("same major passes; a different major or a missing declaration fails", () => {
    assert.equal(compareContracts(contracts, { api: { "documents-nestjs@0.2.0": ["documents.http/v1"] }, web: { "documents-next@0.1.0": ["documents.http/v1"] } })[0]!.level, "ok");
    const v2 = compareContracts(contracts, { api: { "documents-nestjs@0.2.0": ["documents.http/v2"] }, web: { "documents-next@0.1.0": ["documents.http/v1"] } })[0]!;
    assert.equal(v2.level, "error");
    assert.match(v2.message, /api pins documents-nestjs@0\.2\.0, which implements documents\.http\/v2/);
    assert.match(compareContracts(contracts, { api: { "documents-nestjs@0.2.0": [] }, web: { "documents-next@0.1.0": ["documents.http/v1"] } })[0]!.message, /does not declare/);
  });
});

describe("journal", () => {
  test("restore removes the directories the operation created, and a created root", async () => {
    const root = join(base, "journal-root");
    await mkdir(join(root, "keep"), { recursive: true });
    await writeFile(join(root, "keep", "file.txt"), "kept");
    const before = await tree(root);
    const journal = await Journal.begin(root, "test", { failpoints: false });
    await journal.write(join(root, "a", "b", "c.txt"), "new");
    await journal.write(join(root, "keep", "d.txt"), "new");
    await journal.rollback();
    assert.deepEqual(await tree(root), before);

    const fresh = join(base, "journal-fresh");
    await mkdir(fresh);
    const second = await Journal.begin(fresh, "test", { createdRoot: true, failpoints: false });
    await second.write(join(fresh, "x", "y.txt"), "new");
    // A crash: the journal stays; `recover` restores from disk.
    assert.ok(existsSync(join(fresh, ".cloudskit", "journal.json")));
    await recover(fresh);
    assert.ok(!existsSync(fresh), "the created root is gone");
  });
});

describe("create <blueprint>", () => {
  test("dry run plans every app and writes nothing", async () => {
    const { plan } = await create("dry", { yes: true }, { dryRun: true });
    assert.deepEqual(plan.apps.map((a) => a.name), ["api", "web", "mobile"]);
    assert.ok(plan.writes > 50);
    assert.ok(plan.apps.find((a) => a.name === "web")!.files.some((f) => f.path === "apps/web/app/documents/page.tsx" && f.ownership === "example"));
    assert.ok(!existsSync(join(base, "dry")));
  });

  test("blocked combinations fail before any write", async () => {
    await assert.rejects(create("blocked1", { roles: { backend: "nestjs", web: "none", mobile: "none" } }), fullText(/Select at least one client/));
    await assert.rejects(create("blocked2", { yes: true, roles: { web: "react" } }), fullText(/react is not a supported web/));
    await assert.rejects(create("blocked3", { yes: true, without: ["documents"] }), fullText(/documents is required/));
    await assert.rejects(create("blocked4", { yes: true, with: ["payments"] }), fullText(/has no capability "payments"/));
    for (const dir of ["blocked1", "blocked2", "blocked3", "blocked4"]) assert.ok(!existsSync(join(base, dir)), dir);
  });

  test("files, records and wiring for a web-only project", async () => {
    const { plan, pending } = await create("webonly", { roles: { backend: "nestjs", web: "nextjs", mobile: "none" } });
    const root = join(base, "webonly");
    assert.ok(!existsSync(join(root, "apps", "mobile")));
    assert.deepEqual(pending.map((p) => [p.app, p.step]), [["api", "npm install"], ["web", "npm install"]]);
    const project = JSON.parse(await readFile(join(root, ".cloudskit", "project.json"), "utf8"));
    assert.equal(project.blueprint, "documents-app@0.1.0");
    assert.deepEqual(project.connections, [{ auth: "cookie", contract: "documents.http/v1", from: "web", to: "api" }]);
    assert.equal(project.apps.api.devPort, 3000);
    const lock = JSON.parse(await readFile(join(root, ".cloudskit", "project.lock.json"), "utf8"));
    assert.equal(lock.blueprint.id, "documents-app");
    assert.deepEqual(lock.contracts["documents.http/v1"].consumers, ["web"]);
    assert.ok(lock.files.some((f: { path: string; ownership: string }) => f.path === "apps/web/app/documents/page.tsx" && f.ownership === "example"));
    assert.equal(lock.pending.length, 2);
    const readme = await readFile(join(root, "README.md"), "utf8");
    assert.match(readme, /\| web \| `apps\/web` \| nextjs \| http:\/\/localhost:3001 \|/);
    assert.doesNotMatch(readme, /mobile/);
    assert.match(await readFile(join(root, "apps", "web", "app", "documents", "page.tsx"), "utf8"), /from "@\/lib\/documents\/hooks"/);
    assert.equal(plan.writes, (await tree(root)).filter((p) => statSync(p).isFile()).length, "every planned write, and nothing else");
  });

  test("an injected failure in the last app's files leaves nothing behind", async () => {
    const { plan } = await create("failing", { yes: true }, { dryRun: true });
    const appFiles = plan.apps.reduce((n, a) => n + a.files.length, 0);
    process.env.CLOUDS_KIT_TEST_FAIL_AT = String(appFiles); // the last file of the last app
    try {
      await assert.rejects(create("failing", { yes: true }), /Injected failure at write \d+ — rolled back \d+ path\(s\); nothing was created/);
    } finally {
      delete process.env.CLOUDS_KIT_TEST_FAIL_AT;
    }
    assert.ok(!existsSync(join(base, "failing")));

    // An existing empty directory stays exactly as it was.
    await mkdir(join(base, "failing-empty"));
    process.env.CLOUDS_KIT_TEST_FAIL_AT = String(appFiles);
    try {
      await assert.rejects(create("failing-empty", { yes: true }), /nothing was created/);
    } finally {
      delete process.env.CLOUDS_KIT_TEST_FAIL_AT;
    }
    assert.deepEqual(await readdir(join(base, "failing-empty")), []);
  });

  test("a create inside an existing project is refused", async () => {
    await assert.rejects(
      createFromBlueprint({ open, blueprint: "documents-app", name: "nested", dir: join(base, "webonly", "nested"), selection: selection({ yes: true }), sets: {}, examples: true, install: false, dryRun: true, log: () => {} }),
      /inside an existing CloudsKit project/
    );
  });
});

describe("examples that replace starter files (toolkit 0.5.0)", () => {
  test("auth-app replaces the starters' entry files and records them as examples", async () => {
    const plan = await createFromBlueprint({
      open,
      blueprint: "auth-app",
      name: "replaces",
      dir: join(base, "replaces"),
      selection: selection({ yes: true }),
      sets: {},
      examples: true,
      install: false,
      dryRun: false,
      log: () => {},
    });
    const files = plan.plan.apps.flatMap((a) => a.files);
    for (const path of ["apps/web/app/layout.tsx", "apps/web/app/page.tsx", "apps/mobile/lib/main.dart"]) {
      assert.ok(files.some((f) => f.path === path && f.ownership === "example"), `${path} is an example`);
    }
    assert.match(await readFile(join(base, "replaces", "apps/web/app/layout.tsx"), "utf8"), /AppFrame/);
    assert.match(await readFile(join(base, "replaces", "apps/mobile/lib/main.dart"), "utf8"), /AuthController/);
  });

});

describe("fullstack blueprint", () => {
  const createFullstack = (name: string, roles: BlueprintSelection["roles"]) =>
    createFromBlueprint({
      open,
      blueprint: "fullstack",
      name,
      dir: join(base, name),
      selection: selection({ roles }),
      sets: {},
      examples: true,
      install: false,
      dryRun: false,
      log: () => {},
    });

  test("--yes defaults to api + web, without the mobile app", async () => {
    const fullstack = (await resolveBlueprint(open, "fullstack")).manifest;
    assert.deepEqual((await resolveSelection(fullstack, selection({ yes: true }))).apps, { api: "nestjs", web: "nextjs", mobile: "none" });
  });

  test("api + web: compose, Dockerfiles and Kiro files as scaffold, with no secret values", async () => {
    const { plan } = await createFullstack("taskflow", { backend: "nestjs", web: "nextjs", mobile: "none" });
    const root = join(base, "taskflow");
    const lock = JSON.parse(await readFile(join(root, ".cloudskit", "project.lock.json"), "utf8"));
    const owned = new Map<string, string>(lock.files.map((f: { path: string; ownership: string }) => [f.path, f.ownership]));
    for (const path of [
      "docker-compose.yml",
      ".env.example",
      "apps/api/Dockerfile",
      "apps/api/.dockerignore",
      "apps/web/Dockerfile",
      "apps/web/.dockerignore",
      ".kiro/steering/product.md",
      ".kiro/steering/tech.md",
      ".kiro/steering/structure.md",
      ".kiro/hooks/api-tests.json",
      ".kiro/hooks/web-typecheck.json",
      ".kiro/hooks/contracts-verify.json",
    ]) {
      assert.equal(owned.get(path), "scaffold", path);
    }
    assert.equal(plan.writes, (await tree(root)).filter((p) => statSync(p).isFile()).length, "every planned write, and nothing else");

    const compose = await readFile(join(root, "docker-compose.yml"), "utf8");
    assert.match(compose, /^name: taskflow$/m);
    assert.match(compose, /image: postgres:16/);
    assert.match(compose, /AUTH_SECRET: \$\{AUTH_SECRET:\?/);
    assert.match(compose, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?/);
    assert.match(compose, /DATABASE_URL: postgres:\/\/.*@postgres:5432\//);
    assert.match(compose, /CORS_ORIGINS: http:\/\/localhost:\$\{WEB_PORT:-3001\}/);
    assert.match(compose, /NEXT_PUBLIC_API_URL: http:\/\/localhost:\$\{API_PORT:-3000\}/);
    assert.doesNotMatch(compose, /\{\{|\}\}/);

    // T9: secrets are declared without values, in the root and the API's .env.example.
    const env = await readFile(join(root, ".env.example"), "utf8");
    assert.match(env, /^AUTH_SECRET=$/m);
    assert.match(env, /^POSTGRES_PASSWORD=$/m);
    assert.match(await readFile(join(root, "apps", "api", ".env.example"), "utf8"), /^DATABASE_URL=$/m);

    for (const hook of ["api-tests", "web-typecheck", "contracts-verify"]) {
      const file = JSON.parse(await readFile(join(root, ".kiro", "hooks", `${hook}.json`), "utf8"));
      assert.equal(file.version, "v1", hook);
      for (const h of file.hooks) {
        assert.equal(h.trigger, "PostFileSave", hook);
        assert.ok(new RegExp(h.matcher), hook);
        assert.ok(h.action.type === "agent" ? h.action.prompt : h.action.command, hook);
      }
    }
    assert.match(await readFile(join(root, ".kiro", "steering", "tech.md"), "utf8"), /^---\ninclusion: always\n---\n/);
    const readme = await readFile(join(root, "README.md"), "utf8");
    assert.match(readme, /clouds-kit dev/);
    assert.match(readme, /docker compose up --build/);
  });

  test("api + mobile: no web Dockerfile, compose service or hook", async () => {
    await createFullstack("mobileonly", { backend: "nestjs", web: "none", mobile: "flutter" });
    const root = join(base, "mobileonly");
    assert.ok(!existsSync(join(root, "apps", "web")));
    assert.ok(!existsSync(join(root, ".kiro", "hooks", "web-typecheck.json")));
    const compose = await readFile(join(root, "docker-compose.yml"), "utf8");
    assert.doesNotMatch(compose, /^ {2}web:/m);
    assert.doesNotMatch(compose, /CORS_ORIGINS/);
    assert.ok(existsSync(join(root, "apps", "api", "Dockerfile")));
  });
});
