import { strict as assert } from "node:assert";
import { test } from "node:test";
import { loadConfig } from "../src/config";

test("defaults: profile port, CORS disabled", () => {
  assert.deepEqual(loadConfig({}), { port: 4000, corsOrigins: [] });
});

test("PORT and a comma-separated origin list", () => {
  assert.deepEqual(loadConfig({ PORT: "8080", CORS_ORIGINS: "http://localhost:3001, https://app.example.com" }), {
    port: 8080,
    corsOrigins: ["http://localhost:3001", "https://app.example.com"],
  });
});

test("invalid values fail at startup, not at the first request", () => {
  assert.throws(() => loadConfig({ PORT: "eighty" }), /PORT must be an integer/);
  assert.throws(() => loadConfig({ CORS_ORIGINS: "https://app.example.com/path" }), /bare origins/);
  assert.throws(() => loadConfig({ CORS_ORIGINS: "not a url" }), /invalid origin/);
});
