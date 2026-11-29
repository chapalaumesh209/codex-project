import "dotenv/config";
import { z } from "zod";
import { PASSWORD_MIN_LENGTH } from "../src/lib/password-policy";
import { pool, transaction } from "../src/lib/db";
import { passwordHash } from "../src/lib/security";
const p = z
  .object({
    email: z.email(),
    full_name: z.string().min(2),
    password: z.string().min(PASSWORD_MIN_LENGTH),
    organization_id: z.uuid(),
    role: z.enum(["owner", "hr", "it", "finance", "procurement", "reviewer"]),
  })
  .parse({
    email: process.env.MEMBER_EMAIL,
    full_name: process.env.MEMBER_NAME,
    password: process.env.MEMBER_PASSWORD,
    organization_id: process.env.MEMBER_ORG_ID,
    role: process.env.MEMBER_ROLE,
  });
await transaction(async (db) => {
  const user = (
    await db.query(
      "INSERT INTO users(email,full_name,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET full_name=EXCLUDED.full_name RETURNING id",
      [p.email, p.full_name, passwordHash(p.password)],
    )
  ).rows[0];
  await db.query(
    "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(organization_id,user_id) DO UPDATE SET role=EXCLUDED.role,active=true",
    [p.organization_id, user.id, p.role],
  );
});
console.log(
  "Organization membership provisioned. Existing passwords were not changed.",
);
await pool.end();
