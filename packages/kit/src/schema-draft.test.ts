import { strict as assert } from "node:assert";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";
import { resolveComposition } from "./compose";
import { catalog as catalogSchema } from "./schema";
import {
  blueprintManifest,
  ciPresetManifest,
  infraPresetManifest,
  projectLock,
  projectManifest,
  type BlueprintManifest,
} from "./schema-draft";

/**
 * Keeps the proposed manifests (docs/MANIFESTS.md) and the illustrative
 * examples (docs/examples/) honest: every example parses against its draft
 * schema, the examples agree with each other, and none of them leaks into
 * the installable release catalog.
 */

const repo = join(__dirname, "..", "..", "..");
const examples = join(repo, "docs", "examples");
const load = async (name: string): Promise<unknown> => JSON.parse(await readFile(join(examples, name), "utf8"));

const schemas = {
  ".blueprint.json": blueprintManifest,
  ".ci-preset.json": ciPresetManifest,
  ".infra-preset.json": infraPresetManifest,
  ".project.json": projectManifest,
  ".project.lock.json": projectLock,
} as const;

describe("draft manifests", () => {
  test("every example parses against its draft schema and is marked illustrative", async () => {
    const files = (await readdir(examples)).filter((f) => f.endsWith(".json"));
    assert.ok(files.length >= 5, "expected the five documented examples");
    for (const file of files) {
      const suffix = (Object.keys(schemas) as (keyof typeof schemas)[])
        .sort((a, b) => b.length - a.length)
        .find((s) => file.endsWith(s));
      assert.ok(suffix, `${file}: no draft schema for this file name`);
      const raw = (await load(file)) as Record<string, unknown>;
      const parsed = schemas[suffix].safeParse(raw);
      assert.ok(parsed.success, `${file}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues, null, 2)}`);
      assert.match(String(raw.$comment), /^ILLUSTRATIVE/, `${file}: $comment must start with ILLUSTRATIVE`);
    }
  });

  test("illustrative assets stay out of the release catalog", async () => {
    const released = catalogSchema.parse(JSON.parse(await readFile(join(repo, "catalog", "catalog.json"), "utf8")));
    const ids = new Set([
      ...released.modules.map((m) => m.id),
      ...released.starters.map((s) => s.id),
      ...released.capabilities.map((c) => c.id),
      ...released.skills.map((s) => s.id),
    ]);
    for (const illustrative of ["booking", "github-actions-standard", "compose-host", "booking-nestjs", "booking-next", "booking-flutter"]) {
      assert.ok(!ids.has(illustrative), `${illustrative} must not be released while illustrative`);
    }
  });

  test("starters the examples pin are released, and the example lock records their real checksums", async () => {
    const released = catalogSchema.parse(JSON.parse(await readFile(join(repo, "catalog", "catalog.json"), "utf8")));
    const versionOf = (id: string, version: string) => released.starters.find((s) => s.id === id)?.versions.find((v) => v.version === version);
    const blueprint = (await load("booking.blueprint.json")) as BlueprintManifest;
    for (const app of Object.values(blueprint.apps)) {
      for (const choice of app.choices) {
        if (!choice.starter) continue;
        const [id, version] = choice.starter.split("@") as [string, string];
        if (["nestjs", "nextjs", "flutter"].includes(choice.framework)) assert.ok(versionOf(id, version), `${choice.starter} is pinned but not released`);
      }
    }
    const lock = projectLock.parse(await load("bookly.project.lock.json"));
    for (const [name, app] of Object.entries(lock.apps)) {
      const entry = app.starter && versionOf(app.starter.id, app.starter.version);
      if (entry) assert.equal(app.starter!.sha256, entry.sha256, `${name}: bookly lock must carry the released checksum`);
    }
  });

  test("blueprint rules reject inconsistent manifests", async () => {
    const base = (await load("booking.blueprint.json")) as BlueprintManifest;
    const broken = structuredClone(base);
    delete (broken.apps.web!.choices[0]!.modules as Record<string, string>).booking;
    broken.apps.api!.default = "none";
    broken.environment.push({ app: "api", name: "LEAKED_KEY", required: true, secret: true, description: "x", devValue: "abc" });
    const result = blueprintManifest.safeParse(broken);
    assert.ok(!result.success);
    const messages = result.error.issues.map((i) => i.message).join("\n");
    assert.match(messages, /required capability booking has no nextjs module/);
    assert.match(messages, /required app cannot default to none/);
    assert.match(messages, /secrets never carry a value/);
  });

  test("CI preset rules: write scopes are justified and deploys are approval-gated", async () => {
    const base = (await load("github-actions-standard.ci-preset.json")) as Record<string, any>;
    const unjustified = structuredClone(base);
    unjustified.permissionNotes = {};
    assert.match(JSON.stringify(ciPresetManifest.safeParse(unjustified).error?.issues), /container-release\.packages/);
    const ungated = structuredClone(base);
    ungated.environments = [];
    assert.match(JSON.stringify(ciPresetManifest.safeParse(ungated).error?.issues), /approval-gated environment/);
  });

  test("infrastructure presets never publish ports", async () => {
    const base = (await load("compose-host.infra-preset.json")) as Record<string, any>;
    base.network.publishPorts = true;
    assert.ok(!infraPresetManifest.safeParse(base).success);
  });
});

describe("draft composition (resolveComposition)", () => {
  const blueprint = async () => blueprintManifest.parse(await load("booking.blueprint.json"));
  const frameworks = (r: ReturnType<typeof resolveComposition>) =>
    Object.fromEntries(Object.entries(r.project?.apps ?? {}).map(([k, v]) => [k, v.framework]));

  test("defaults: clouds-kit create booking bookly", async () => {
    const result = resolveComposition(await blueprint(), { name: "bookly" });
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(frameworks(result), { api: "nestjs", web: "nextjs", mobile: "flutter" });
    assert.deepEqual(result.project!.presets, { ci: null, infra: null }, "presets are never implied");
    assert.equal(result.buildable, false, "planned choices are not buildable");
  });

  test("explicit selection with presets reproduces the documented project manifest", async () => {
    const result = resolveComposition(await blueprint(), {
      name: "bookly",
      apps: { api: "nestjs", web: "nextjs", mobile: "flutter" },
      ci: "github-actions-standard@0.1.0",
      infra: "compose-host@0.1.0",
    });
    assert.deepEqual(result.blockers, []);
    const { $comment: _ignored, ...expected } = projectManifest.parse(await load("bookly.project.json"));
    assert.deepEqual(result.project, expected);
    const modules = result.assets.filter((a) => a.kind === "module").map((a) => `${a.app}:${a.ref}`).sort();
    assert.ok(modules.includes("mobile:haptics-flutter@0.1.0"));
    assert.ok(!modules.some((m) => m.includes("notifications")), "optional notifications defaults off");
  });

  test("the documented project lock agrees with the manifest and blueprint", async () => {
    const bp = await blueprint();
    const project = projectManifest.parse(await load("bookly.project.json"));
    const lock = projectLock.parse(await load("bookly.project.lock.json"));
    assert.equal(`${lock.blueprint!.id}@${lock.blueprint!.version}`, project.blueprint);
    assert.deepEqual(Object.keys(lock.apps).sort(), Object.keys(project.apps).sort());
    for (const [name, app] of Object.entries(lock.apps)) {
      assert.equal(app.framework, project.apps[name]!.framework);
      const choice = bp.apps[name]!.choices.find((c) => c.framework === app.framework)!;
      assert.equal(`${app.starter!.id}@${app.starter!.version}`, choice.starter);
    }
    for (const [contract, entry] of Object.entries(lock.contracts)) {
      const capability = bp.capabilities.find((c) => c.contract === contract)!;
      for (const [name, ref] of Object.entries(entry.implementations)) {
        const choice = bp.apps[name]!.choices.find((c) => c.framework === project.apps[name]!.framework)!;
        assert.equal(ref, choice.modules[capability.id], `${contract} ${name}`);
      }
    }
    assert.equal(`${lock.presets.ci!.id}@${lock.presets.ci!.version}`, project.presets.ci);
    assert.equal(`${lock.presets.infra!.id}@${lock.presets.infra!.version}`, project.presets.infra);
  });

  test("--web none keeps mobile-only capabilities", async () => {
    const result = resolveComposition(await blueprint(), { name: "bookly", apps: { web: "none" } });
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(frameworks(result), { api: "nestjs", mobile: "flutter" });
    assert.ok(result.project!.capabilities.includes("haptics"));
    assert.deepEqual(result.project!.connections.map((c) => c.from), ["mobile"]);
  });

  test("--mobile none skips haptics with a note, not a failure", async () => {
    const result = resolveComposition(await blueprint(), { name: "bookly", apps: { mobile: "none" } });
    assert.deepEqual(result.blockers, []);
    assert.ok(!result.project!.capabilities.includes("haptics"));
    assert.ok(result.notes.some((n) => n.startsWith("haptics skipped")));
  });

  test("express + react + react-native", async () => {
    const result = resolveComposition(await blueprint(), { name: "bookly", apps: { api: "express", web: "react", mobile: "react-native" } });
    assert.deepEqual(result.blockers, []);
    assert.deepEqual(frameworks(result), { api: "express", web: "react", mobile: "react-native" });
  });

  test("blockers: no client, missing backend, unsupported framework, undeclared preset, impossible capability", async () => {
    const bp = await blueprint();
    assert.match(resolveComposition(bp, { name: "bookly", apps: { web: "none", mobile: "none" } }).blockers.join("\n"), /at least one client/);
    assert.match(resolveComposition(bp, { name: "bookly", apps: { api: "none" } }).blockers.join("\n"), /required/);
    assert.match(resolveComposition(bp, { name: "bookly", apps: { web: "flutter" } }).blockers.join("\n"), /not a supported web/);
    assert.match(resolveComposition(bp, { name: "bookly", infra: "kubernetes@1.0.0" }).blockers.join("\n"), /not declared compatible/);
    assert.match(
      resolveComposition(bp, { name: "bookly", apps: { mobile: "none" }, capabilities: { haptics: true } }).blockers.join("\n"),
      /haptics needs a mobile app/
    );
    assert.match(resolveComposition(bp, { name: "Bookly" }).blockers.join("\n"), /kebab-case/);
  });
});
