import { pool, one, transaction, AppError, type Actor } from "./db";
import {
  token,
  hash,
  passwordValid,
  rateLimit,
  checkOrigin,
  origin,
} from "./security";
export function cookie(req: Request, name = "of_session") {
  const value = (req.headers.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(name + "="));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : undefined;
}
export async function login(email: string, password: string, rateKey: string) {
  email = email.trim().toLowerCase();
  // Keep account-level brute-force protection without letting one demo user
  // consume every other user's login allowance on the same local address.
  await rateLimit("login:ip:" + rateKey, 50, 300);
  await rateLimit("login:account:" + email, 10, 300);
  const db = await pool.connect();
  try {
    const user = await one(
      db,
      "SELECT * FROM users WHERE lower(email)=lower($1)",
      [email],
    );
    const dummy = "00000000000000000000000000000000:".concat("00".repeat(64));
    const ok = passwordValid(password, user?.password_hash || dummy);
    if (!user || !ok)
      throw new AppError(401, "Email or password is incorrect.");
    const member = await one(
      db,
      "SELECT * FROM organization_members WHERE user_id=$1 AND active=true ORDER BY organization_id LIMIT 1",
      [user.id],
    );
    if (!member) throw new AppError(403, "No active organization membership.");
    const raw = token();
    await db.query(
      "INSERT INTO sessions(token_hash,user_id,organization_id,expires_at) VALUES($1,$2,$3,now()+interval '12 hours')",
      [hash(raw), user.id, member.organization_id],
    );
    return raw;
  } finally {
    db.release();
  }
}
export async function authenticate(
  req: Request,
  mcpOnly = false,
): Promise<Actor> {
  const rawBearer = req.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/i)?.[1];
  const session = !mcpOnly ? cookie(req) : undefined;
  let row;
  if (rawBearer) {
    const result = await pool.query(
      `SELECT t.user_id,t.organization_id,t.id AS token_id,m.role FROM api_tokens t JOIN organization_members m ON m.user_id=t.user_id AND m.organization_id=t.organization_id WHERE t.token_hash=$1 AND t.revoked_at IS NULL AND t.expires_at>now() AND m.active=true
   UNION ALL SELECT t.user_id,t.organization_id,t.id AS token_id,m.role FROM oauth_tokens t JOIN organization_members m ON m.user_id=t.user_id AND m.organization_id=t.organization_id WHERE t.access_hash=$1 AND t.revoked_at IS NULL AND t.expires_at>now() AND m.active=true AND t.resource=$2 LIMIT 1`,
      [hash(rawBearer), origin() + "/mcp"],
    );
    row = result.rows[0];
    if (
      !row &&
      !mcpOnly &&
      process.env.SUPABASE_URL &&
      process.env.SUPABASE_ANON_KEY
    ) {
      const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
        headers: {
          apikey: process.env.SUPABASE_ANON_KEY,
          authorization: `Bearer ${rawBearer}`,
        },
      });
      if (res.ok) {
        const user = await res.json();
        row = (
          await pool.query(
            "SELECT m.user_id,m.organization_id,m.role FROM users u JOIN organization_members m ON m.user_id=u.id WHERE u.supabase_user_id=$1 AND m.active=true LIMIT 1",
            [user.id],
          )
        ).rows[0];
      }
    }
  } else if (session)
    row = (
      await pool.query(
        "SELECT s.user_id,s.organization_id,m.role FROM sessions s JOIN organization_members m ON m.user_id=s.user_id AND m.organization_id=s.organization_id WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND m.active=true",
        [hash(session)],
      )
    ).rows[0];
  if (!row)
    throw new AppError(
      401,
      "Sign in to your organization to continue.",
      "unauthorized",
    );
  await rateLimit("actor:" + row.user_id, 180, 60);
  if (
    !mcpOnly &&
    !rawBearer &&
    !["GET", "HEAD", "OPTIONS"].includes(req.method)
  )
    checkOrigin(req);
  return {
    userId: row.user_id,
    orgId: row.organization_id,
    role: row.role,
    source: mcpOnly ? "mcp" : "web",
    tokenId: row.token_id,
  };
}
export async function portalActor(raw: string): Promise<Actor> {
  if (!/^[\w-]{43}$/.test(raw))
    throw new AppError(401, "This invitation is invalid or has expired.");
  // Discovery returns only scope; all business reads then go through forced RLS.
  const row = await transaction(async (db) => {
    await db.query("SELECT set_config('app.portal_token_hash',$1,true)", [
      hash(raw),
    ]);
    return one(
      db,
      "SELECT organization_id,entity_id,id FROM portal_invitations WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>now()",
      [hash(raw)],
    );
  });
  if (!row)
    throw new AppError(401, "This invitation is invalid or has expired.");
  await rateLimit("portal:" + row.id, 80, 60);
  return {
    orgId: row.organization_id,
    entityId: row.entity_id,
    userId: row.id,
    role: "portal",
    source: "portal",
  };
}
export function sessionCookie(raw: string) {
  return `of_session=${raw}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}
export async function issueApiToken(a: Actor, label: string) {
  if (a.role !== "owner")
    throw new AppError(
      403,
      "Only organization owners can issue MCP credentials.",
    );
  const raw = token();
  const r = await pool.query(
    "INSERT INTO api_tokens(token_hash,user_id,organization_id,label,expires_at) VALUES($1,$2,$3,$4,now()+interval '7 days') RETURNING id,expires_at",
    [hash(raw), a.userId, a.orgId, label],
  );
  return { ...r.rows[0], token: raw };
}
