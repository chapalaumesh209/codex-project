import EmbeddedPostgres from "embedded-postgres";
import { mkdir, readFile } from "node:fs/promises";
await mkdir(".local", { recursive: true });
const pg = new EmbeddedPostgres({
  databaseDir: ".local/postgres",
  user: "onboardflow",
  password: "local-dev-only",
  port: 55432,
  persistent: true,
  createPostgresUser: false,
});
try {
  await readFile(".local/postgres/PG_VERSION", "utf8");
  console.log("Reusing the existing local PostgreSQL database.");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  await pg.initialise();
}
await pg.start();
const admin = pg.getPgClient("postgres");
await admin.connect();
try {
  const existing = await admin.query(
    "SELECT 1 FROM pg_database WHERE datname=$1",
    ["onboardflow"],
  );
  if (!existing.rowCount) await admin.query("CREATE DATABASE onboardflow");
} finally {
  await admin.end();
}
console.log(
  "Local PostgreSQL ready on 127.0.0.1:55432. Data persists in .local/postgres.",
);
for (const sig of ["SIGINT", "SIGTERM"] as const)
  process.on(sig, async () => {
    await pg.stop();
    process.exit(0);
  });
setInterval(() => {}, 60000);
