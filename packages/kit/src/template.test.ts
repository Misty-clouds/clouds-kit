import { strict as assert } from "node:assert";
import { test } from "node:test";
import { render } from "./template";

const context = { profile: { tenancy: { mode: "single", ownerKey: "acme" }, web: { transport: "fetch" } }, options: { db: "" } };

test("values, conditionals and pass-through braces", () => {
  const template = [
    "owner {{ profile.tenancy.ownerKey }}",
    "{{#if profile.tenancy.mode=organization}}",
    "org",
    "{{else}}",
    "single",
    "{{/if}}",
    "{{#if options.db!=}}",
    "db",
    "{{/if}}",
    'style={{ color: "red" }} ${dart}',
    "",
  ].join("\n");
  assert.equal(render(template, context, "t"), 'owner acme\nsingle\nstyle={{ color: "red" }} ${dart}\n');
});

test("missing values and unbalanced blocks fail loudly", () => {
  assert.throws(() => render("{{ profile.nope }}", context, "t"), /not defined/);
  assert.throws(() => render("{{#if a=b}}x", context, "t"), /unbalanced/);
});
