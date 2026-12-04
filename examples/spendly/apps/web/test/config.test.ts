import { strict as assert } from "node:assert";
import { test } from "node:test";
import { apiBaseUrl } from "../lib/config";

test("API base: unset means same-origin, trailing slashes are dropped", () => {
  assert.equal(apiBaseUrl(undefined), "");
  assert.equal(apiBaseUrl("http://localhost:3000/"), "http://localhost:3000");
  assert.equal(apiBaseUrl("https://api.example.com/v1//"), "https://api.example.com/v1");
});

test("API base: a relative or malformed value fails loudly", () => {
  assert.throws(() => apiBaseUrl("/api"), /absolute URL/);
});
