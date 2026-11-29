import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, audit, setDatabaseRole, transaction, type Actor } from "./db";
import { hash, passwordHash, rateLimit, token } from "./security";
import { initializeWorkspace } from "./workspace-defaults";
import { PASSWORD_MIN_LENGTH } from "./password-policy";

export const registrationSchema = z
  .object({
    organization_name: z.string().trim().min(2).max(120),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    password: z.string().min(PASSWORD_MIN_LENGTH).max(128),
  })
  .strict();

export async function registerWorkspace(
  input: unknown,
  ip: string,
  mode: "signup" | "demo" = "signup",
) {
  if (mode === "signup" && process.env.PUBLIC_SIGNUP_ENABLED === "false")
    throw new AppError(403, "Workspace registration is currently closed.");
  const p = registrationSchema.parse(input);
  const namespace = mode === "demo" ? "demo" : "signup";
  await rateLimit(`${namespace}:ip:${ip}`, mode === "demo" ? 30 : 5, 3600);
  await rateLimit(`${namespace}:global`, 100, 3600);
  const orgId = randomUUID(),
    userId = randomUUID(),
    raw = token();
  const actor: Actor = { orgId, userId, role: "owner", source: "web" };
  const storedPassword = passwordHash(p.password);
  try {
    await transaction(async (db) => {
      await setDatabaseRole(db, "registration");
      await db.query(
        "INSERT INTO organizations(id,name,email_domain,settings) VALUES($1,$2,$3,$4)",
        [
          orgId,
          p.organization_name,
          p.email.split("@")[1],
          JSON.stringify({
            synthetic: true,
            starter_workspace: true,
            timezone: "Asia/Kolkata",
            work_locations: ["Hyderabad", "Remote"],
            working_hours: "09:00–18:00 Asia/Kolkata",
          }),
        ],
      );
      await db.query("RESET ROLE");
      await db.query(
        "INSERT INTO users(id,email,full_name,password_hash) VALUES($1,$2,$3,$4)",
        [userId, p.email, p.full_name, storedPassword],
      );
      await db.query(
        "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
        [orgId, userId],
      );
      await db.query(
        "INSERT INTO sessions(token_hash,user_id,organization_id,expires_at) VALUES($1,$2,$3,now()+interval '12 hours')",
        [hash(raw), userId, orgId],
      );
      await setDatabaseRole(db, "tenant");
      await db.query("SELECT set_config('app.organization_id',$1,true)", [
        orgId,
      ]);
      await initializeWorkspace(db, orgId);
      await audit(db, actor, "workspace.created", null, {
        starter_workspace: true,
      });
    });
  } catch (error) {
    if (
      (error as { code?: string; constraint?: string }).code === "23505" &&
      (error as { constraint?: string }).constraint === "users_email_key"
    )
      throw new AppError(
        409,
        "This email is already registered. Sign in to your existing workspace.",
      );
    throw error;
  }
  return { session: raw, organization_id: orgId };
}
