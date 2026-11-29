import "dotenv/config";
import { PASSWORD_MIN_LENGTH } from "../src/lib/password-policy";
import { initializeWorkspace } from "../src/lib/workspace-defaults";
import { pool, transaction, tenant, one, type Actor } from "../src/lib/db";
import { passwordHash } from "../src/lib/security";
import { randomBytes } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
const ORG = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const email = process.env.SEED_OWNER_EMAIL || "owner@brightwave.example";
const supplied = process.env.SEED_OWNER_PASSWORD;
const password = supplied || randomBytes(18).toString("base64url");
if (password.length < PASSWORD_MIN_LENGTH)
  throw new Error(
    `Seed password must have at least ${PASSWORD_MIN_LENGTH} characters.`,
  );
const created = await transaction(async (db) => {
  const existing = await one(db, "SELECT id FROM organizations WHERE id=$1", [
    ORG,
  ]);
  if (existing) return false;
  await db.query(
    "INSERT INTO organizations(id,name,email_domain,address,currency,settings) VALUES($1,$2,$3,$4,$5,$6)",
    [
      ORG,
      "BrightWave Technologies",
      "brightwave.example",
      "Synthetic office · Hyderabad, India",
      "INR",
      JSON.stringify({
        synthetic: true,
        work_locations: ["Hyderabad", "Remote"],
        working_hours: "09:00–18:00 Asia/Kolkata",
        timezone: "Asia/Kolkata",
      }),
    ],
  );
  await db.query(
    "INSERT INTO users(id,email,full_name,password_hash) VALUES($1,$2,$3,$4)",
    [USER, email, "BrightWave Demo Owner", passwordHash(password)],
  );
  await db.query(
    "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
    [ORG, USER],
  );
  return true;
});
const a: Actor = { orgId: ORG, userId: USER, role: "owner", source: "seed" };
await tenant(a, async (db) => {
  if (await one(db, "SELECT id FROM organization_policies LIMIT 1")) return;
  await initializeWorkspace(db, ORG, true);
});
if (created) {
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/reviewer-credentials.txt",
    `Synthetic local demo only\nEmail: ${email}\nPassword: ${password}\n`,
    { mode: 0o600 },
  );
  console.log(
    "Seeded BrightWave. Local reviewer credentials saved to .local/reviewer-credentials.txt (ignored by Git).",
  );
} else console.log("Seed already exists; credentials unchanged.");
await pool.end();
