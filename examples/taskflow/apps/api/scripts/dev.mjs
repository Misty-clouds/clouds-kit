// Development loop with no extra dependencies: compile once, then recompile on change
// (tsc --watch) and restart on new output (node --watch). Reads .env when it exists;
// production sets real environment variables instead.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
const build = ["-p", "tsconfig.build.json"];
const first = spawnSync(process.execPath, [tsc, ...build], { stdio: "inherit" });
if (first.status !== 0) process.exit(first.status ?? 1);

const envFile = existsSync(".env") ? ["--env-file=.env"] : [];
const children = [
  spawn(process.execPath, [tsc, ...build, "--watch", "--preserveWatchOutput"], { stdio: "inherit" }),
  spawn(process.execPath, [...envFile, "--watch", "--enable-source-maps", "dist/main.js"], { stdio: "inherit" }),
];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill("SIGTERM");
  process.exitCode = code;
}
for (const child of children) child.on("exit", (code) => stop(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
