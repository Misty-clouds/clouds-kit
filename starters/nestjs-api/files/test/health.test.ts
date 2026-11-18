import "reflect-metadata";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";

test("GET /health", async () => {
  const app = await NestFactory.create(AppModule, { logger: false });
  await app.listen(0, "127.0.0.1");
  try {
    const response = await fetch(`${await app.getUrl()}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally {
    await app.close();
  }
});
