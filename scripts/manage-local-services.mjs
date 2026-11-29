import { spawnSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const label = "com.onboardflow.local";
const action = process.argv[2] || "status";
if (process.platform !== "darwin") {
  console.error(
    "Background service management requires macOS. Use npm run db:start and npm run dev in separate terminals.",
  );
  process.exit(1);
}
if (!["start", "stop", "status"].includes(action)) {
  console.error("Choose start, stop or status.");
  process.exit(1);
}
function launchctl(args) {
  const result = spawnSync("/bin/launchctl", args, { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}
function running() {
  const result = launchctl(["list", label]);
  return result.status === 0 && /"PID" = \d+/.test(result.stdout);
}
if (action === "stop") {
  const result = launchctl(["remove", label]);
  if (result.status !== 0 && running()) {
    console.error(result.stderr.trim());
    process.exit(1);
  }
  console.log("OnboardFlow background services stopped.");
  process.exit(0);
}
if (action === "start" && !running()) {
  launchctl(["remove", label]);
  await mkdir(join(root, ".local"), { recursive: true });
  const result = launchctl([
    "submit",
    "-l",
    label,
    "-o",
    join(root, ".local/services.stdout.log"),
    "-e",
    join(root, ".local/services.stderr.log"),
    "--",
    process.execPath,
    join(root, "scripts/local-services.mjs"),
  ]);
  if (result.status !== 0) {
    console.error(result.stderr.trim());
    process.exit(1);
  }
}
let ready = false;
for (let attempt = 0; attempt < (action === "start" ? 60 : 1); attempt++) {
  if (!running()) break;
  try {
    const response = await fetch(
      "http://localhost:3000/.well-known/oauth-protected-resource/mcp",
      {
        signal: AbortSignal.timeout(2000),
      },
    );
    const metadata = await response.json();
    ready = response.ok && metadata.resource === "http://localhost:3000/mcp";
    if (ready) break;
  } catch {}
  if (action === "start") await delay(500);
}
console.log(
  ready
    ? "OnboardFlow is running: http://localhost:3000 · MCP: http://localhost:3000/mcp"
    : "OnboardFlow is not ready. Check .local/services.stdout.log and .local/services.stderr.log.",
);
process.exitCode = ready ? 0 : 1;
