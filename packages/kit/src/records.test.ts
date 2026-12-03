import { strict as assert } from "node:assert";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";
import { moduleManifest } from "./schema";
import { render } from "./template";
import {
  fieldLabel,
  isIsoDate,
  parseFields,
  sampleValues,
  singular,
  validateRecord,
} from "../../../capabilities/records/shared/records";

/**
 * The records capability: the shared field model against the records.http/v1 fixtures, the
 * module option patterns against the model, and every module file rendering for the demo specs.
 * scripts/pilot-records.sh proves it end to end in a real app.
 */
const capability = join(__dirname, "..", "..", "..", "capabilities", "records");
const fixture = async (name: string) => JSON.parse(await readFile(join(capability, "contract", "fixtures", `${name}.json`), "utf8"));
const manifest = async (id: string) =>
  moduleManifest.parse(JSON.parse(await readFile(join(capability, "modules", id, "module.json"), "utf8")));

const demoSpecs = ["title:string,done:boolean,due:date?", "title:string,amount:number,category:string,spentOn:date"];

describe("records capability", () => {
  test("fixtures: create input validates, invalid input gives the contract's errors", async () => {
    const fields = parseFields((await fixture("spec")).fields);
    const input = await fixture("create-input");
    assert.deepEqual(validateRecord(fields, input, "create"), { ok: true, values: input });
    assert.deepEqual(validateRecord(fields, await fixture("update-input"), "update"), { ok: true, values: { done: true, due: null } });
    const error = await fixture("validation-error");
    assert.deepEqual(validateRecord(fields, await fixture("invalid-input"), "create"), {
      ok: false,
      message: error.message,
      fieldErrors: error.fieldErrors,
    });
    const record = await fixture("record");
    for (const field of fields) assert.ok(field.name in record, `record.json carries ${field.name}`);
  });

  test("validation: types, optional nulls, trimming, non-objects", () => {
    const fields = parseFields("name:string,amount:number?,on:date?");
    assert.deepEqual(validateRecord(fields, { name: "  x  ", amount: "", on: "" }, "create"), {
      ok: true,
      values: { name: "x", amount: null, on: null },
    });
    assert.equal(validateRecord(fields, { name: "x", amount: Number.NaN }, "create").ok, false);
    assert.equal(validateRecord(fields, [], "create").ok, false);
    assert.deepEqual(validateRecord(fields, {}, "update"), { ok: true, values: {} });
    assert.equal(isIsoDate("2024-02-29"), true);
    assert.equal(isIsoDate("2026-02-29"), false);
    assert.equal(fieldLabel("spentOn"), "Spent on");
    assert.deepEqual(
      ["tasks", "categories", "expenses", "boxes", "addresses", "notes"].map(singular),
      ["task", "category", "expense", "box", "address", "note"]
    );
  });

  test("parseFields refuses what the option pattern refuses", async () => {
    for (const id of ["records-nestjs", "records-next"]) {
      const options = (await manifest(id)).options;
      const pattern = new RegExp(`^(?:${options.find((o) => o.key === "fields")!.pattern})$`);
      const name = new RegExp(`^(?:${options.find((o) => o.key === "name")!.pattern})$`);
      for (const spec of demoSpecs) {
        assert.ok(pattern.test(spec), `${id} accepts ${spec}`);
        assert.equal(validateRecord(parseFields(spec), sampleValues(parseFields(spec)), "create").ok, true);
      }
      for (const bad of ["title", "title:text", "id:string", "createdAt:date", "Title:string", "a:string,", "a:string;b:number"]) {
        assert.ok(!pattern.test(bad), `${id} refuses ${bad}`);
        assert.throws(() => parseFields(bad), Error, `parseFields refuses ${bad}`);
      }
      assert.ok(name.test("tasks") && name.test("expenses"));
      assert.ok(!name.test("Tasks") && !name.test("line-items") && !name.test(""));
    }
    assert.throws(() => parseFields("a:string,a:number"), /twice/);
  });

  test("every module file renders for the demo specs and every store", async () => {
    for (const id of ["records-nestjs", "records-next"]) {
      const files = join(capability, "modules", id, "files");
      for (const file of await readdir(files)) {
        const source = await readFile(join(files, file), "utf8");
        for (const [fields, store] of [[demoSpecs[0], "file"], [demoSpecs[1], "postgres"], [demoSpecs[0], "memory"]] as const) {
          const context = {
            module: { id, version: "0.0.0" },
            options: { name: "tasks", fields, store, dataDir: ".data", databaseUrlEnv: "DATABASE_URL", page: "example", appDir: "app", tests: "node" },
            profile: {
              tenancy: { mode: "single" },
              paths: { nestModules: "src", webLib: "lib" },
              web: { transport: "fetch", apiBaseEnv: "NEXT_PUBLIC_API_URL", importAlias: "@/" },
            },
          };
          const out = render(source, context, `${id}/${file}`);
          assert.doesNotMatch(out, /\{\{(?:#if|\/if|else|\s*[a-z]+\.[a-zA-Z.]+\s*\}\})/, `${id}/${file}: template syntax left`);
          if (file === "records.providers.ts") assert.match(out, store === "postgres" ? /PostgresRecordStore/ : store === "file" ? /FileRecordStore/ : /MemoryRecordStore/);
        }
      }
    }
  });
});
