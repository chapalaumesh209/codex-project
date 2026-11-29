// Run the local app and database together under a parent independent of Codex.
// This is a local development service, not a deployment or a background AI.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { config } from "dotenv";
import pg from "pg";

const root = fileURLToPath(new URL("../", import.meta.url));
config({ path: join(root, ".env"), quiet: true });
const env = {
  ...process.env,
  PATH: `${dirname(process.execPath)}:${process.env.PATH || "/usr/bin:/bin:/usr/sbin:/sbin"}`,
};
const children = new Set();
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  const timeout = setTimeout(() => process.exit(code), 10000);
  timeout.unref();
  Promise.all(
    [...children].map(
      (child) =>
        new Promise((resolve) => {
          if (child.exitCode !== null || child.signalCode !== null)
            return resolve();
          child.once("exit", resolve);
        }),
    ),
  ).then(() => process.exit(code));
}
function start(args) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env,
    stdio: "inherit",
  });
  children.add(child);
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) {
      console.error(`A local service exited (${code ?? "signal"}).`);
      stop(1);
    }
  });
  return child;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop());
start(["--import", "tsx", "scripts/local-postgres.ts"]);
let ready = false;
for (let attempt = 0; attempt < 60 && !stopping; attempt++) {
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 1000,
  });
  try {
    await client.connect();
    await client.query("SELECT 1");
    ready = true;
    break;
  } catch {
    await delay(500);
  } finally {
    await client.end().catch(() => {});
  }
}
if (!ready) {
  console.error("The local database did not become ready.");
  stop(1);
} else
  start([
    "node_modules/next/dist/bin/next",
    "dev",
    "--hostname",
    "127.0.0.1",
    "--port",
    "3000",
  ]);
