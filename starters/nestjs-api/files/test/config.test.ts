import { strict as assert } from "node:assert";
import { test } from "node:test";
import { loadConfig } from "../src/config";

test("defaults: profile port, CORS disabled", () => {
  assert.deepEqual(loadConfig({}), { port: {{profile.server.port}}, corsOrigins: [] });
});

test("PORT and a comma-separated origin list", () => {
  assert.deepEqual(loadConfig({ PORT: "8080", {{profile.server.corsOriginsEnv}}: "http://localhost:3001, https://app.example.com" }), {
    port: 8080,
    corsOrigins: ["http://localhost:3001", "https://app.example.com"],
  });
});

test("invalid values fail at startup, not at the first request", () => {
  assert.throws(() => loadConfig({ PORT: "eighty" }), /PORT must be an integer/);
  assert.throws(() => loadConfig({ {{profile.server.corsOriginsEnv}}: "https://app.example.com/path" }), /bare origins/);
  assert.throws(() => loadConfig({ {{profile.server.corsOriginsEnv}}: "not a url" }), /invalid origin/);
});
