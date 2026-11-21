import "reflect-metadata";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { setupApp } from "../src/setup";

async function start(corsOrigins: string[] = []) {
  const app = await NestFactory.create(AppModule, { logger: false });
  setupApp(app, { port: 0, corsOrigins });
  await app.listen(0, "127.0.0.1");
  return app;
}

test("GET /health", async () => {
  const app = await start();
  try {
    const response = await fetch(`${await app.getUrl()}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally {
    await app.close();
  }
});

test("CORS allows only the configured origins", async () => {
  const app = await start(["http://localhost:3001"]);
  try {
    const url = `${await app.getUrl()}/health`;
    const allowed = await fetch(url, { headers: { Origin: "http://localhost:3001" } });
    assert.equal(allowed.headers.get("access-control-allow-origin"), "http://localhost:3001");
    assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
    const other = await fetch(url, { headers: { Origin: "https://evil.example" } });
    assert.equal(other.headers.get("access-control-allow-origin"), null);
  } finally {
    await app.close();
  }
});
