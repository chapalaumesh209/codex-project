import { z } from "zod";
import { createHash } from "node:crypto";
import { pool, transaction, one, AppError, type Actor } from "./db";
import { hash, token, origin, rateLimit } from "./security";
const redirectAllowed = (s: string) => {
  try {
    const u = new URL(s);
    return (
      s === "https://claude.ai/api/mcp/auth_callback" ||
      (u.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) &&
        !u.hash &&
        !u.username &&
        !u.password)
    );
  } catch {
    return false;
  }
};
export function oauthMetadata() {
  const base = origin();
  return {
    issuer: base,
    authorization_endpoint: base + "/oauth/authorize",
    token_endpoint: base + "/oauth/token",
    registration_endpoint: base + "/oauth/register",
    revocation_endpoint: base + "/oauth/revoke",
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["onboardflow"],
    client_id_metadata_document_supported: false,
  };
}
export async function registerClient(input: unknown, ip: string) {
  await rateLimit("oauth-register:" + ip, 20, 3600);
  const v = z
    .object({
      client_name: z.string().max(200).optional(),
      redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
      token_endpoint_auth_method: z.literal("none").optional(),
      grant_types: z
        .array(z.enum(["authorization_code", "refresh_token"]))
        .optional(),
      response_types: z.array(z.literal("code")).optional(),
      scope: z.string().optional(),
    })
    .passthrough()
    .parse(input);
  if (v.redirect_uris.some((s) => !redirectAllowed(s)))
    throw new AppError(
      400,
      "Only the official Claude callback or a loopback callback is permitted.",
      "invalid_redirect_uri",
    );
  const id = "of_" + token();
  await pool.query(
    "INSERT INTO oauth_clients(id,name,redirect_uris) VALUES($1,$2,$3)",
    [id, v.client_name || "MCP client", JSON.stringify(v.redirect_uris)],
  );
  return {
    client_id: id,
    client_name: v.client_name || "MCP client",
    redirect_uris: v.redirect_uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}
export async function validateAuthorization(input: Record<string, unknown>) {
  const v = z
    .object({
      client_id: z.string().min(1).max(500),
      redirect_uri: z.url().max(2000),
      response_type: z.literal("code"),
      code_challenge: z.string().regex(/^[\w-]{43}$/),
      code_challenge_method: z.literal("S256"),
      state: z.string().max(2000).optional(),
      scope: z.string().optional(),
      resource: z.string().optional(),
    })
    .passthrough()
    .parse(input);
  if (v.scope && v.scope.split(" ").some((s) => s !== "onboardflow"))
    throw new AppError(400, "Unsupported OAuth scope.", "invalid_scope");
  if (v.resource && v.resource !== origin() + "/mcp")
    throw new AppError(
      400,
      "Resource audience is not this MCP endpoint.",
      "invalid_target",
    );
  const client = (
    await pool.query("SELECT * FROM oauth_clients WHERE id=$1", [v.client_id])
  ).rows[0];
  if (
    !client ||
    !client.redirect_uris.includes(v.redirect_uri) ||
    !redirectAllowed(v.redirect_uri)
  )
    throw new AppError(
      400,
      "OAuth client or callback is not registered.",
      "invalid_client",
    );
  return { ...v, client_name: client.name, resource: origin() + "/mcp" };
}
export async function consent(a: Actor, input: Record<string, unknown>) {
  if (a.role === "portal")
    throw new AppError(403, "An organization account is required.");
  const v = await validateAuthorization(input);
  const raw = token();
  await pool.query(
    "INSERT INTO oauth_codes(code_hash,client_id,user_id,organization_id,redirect_uri,challenge,resource,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '5 minutes')",
    [
      hash(raw),
      v.client_id,
      a.userId,
      a.orgId,
      v.redirect_uri,
      v.code_challenge,
      v.resource,
    ],
  );
  const target = new URL(v.redirect_uri);
  target.searchParams.set("code", raw);
  if (v.state) target.searchParams.set("state", v.state);
  return { redirect: target.toString() };
}
export async function exchange(input: Record<string, unknown>, ip: string) {
  await rateLimit("oauth-exchange:" + ip, 40, 300);
  const v = z
    .object({
      grant_type: z.enum(["authorization_code", "refresh_token"]),
      client_id: z.string().max(500),
      code: z.string().optional(),
      redirect_uri: z.string().optional(),
      code_verifier: z
        .string()
        .min(43)
        .max(128)
        .regex(/^[A-Za-z0-9._~-]+$/)
        .optional(),
      refresh_token: z.string().optional(),
      resource: z.string().optional(),
    })
    .passthrough()
    .parse(input);
  return transaction(async (db) => {
    let grant;
    if (v.grant_type === "authorization_code") {
      if (!v.code || !v.code_verifier || !v.redirect_uri)
        throw new AppError(
          400,
          "Code, verifier and callback are required.",
          "invalid_grant",
        );
      grant = await one(
        db,
        "SELECT * FROM oauth_codes WHERE code_hash=$1 AND client_id=$2 AND redirect_uri=$3 AND consumed_at IS NULL AND expires_at>now() FOR UPDATE",
        [hash(v.code), v.client_id, v.redirect_uri],
      );
      if (
        !grant ||
        createHash("sha256").update(v.code_verifier).digest("base64url") !==
          grant.challenge
      )
        throw new AppError(
          400,
          "Authorization grant is invalid, expired or already consumed.",
          "invalid_grant",
        );
      await db.query(
        "UPDATE oauth_codes SET consumed_at=now() WHERE code_hash=$1",
        [grant.code_hash],
      );
    } else {
      if (!v.refresh_token)
        throw new AppError(400, "Refresh token is required.", "invalid_grant");
      grant = await one(
        db,
        "SELECT * FROM oauth_tokens WHERE refresh_hash=$1 AND client_id=$2 AND revoked_at IS NULL AND refresh_expires_at>now() FOR UPDATE",
        [hash(v.refresh_token), v.client_id],
      );
      if (!grant)
        throw new AppError(
          400,
          "Refresh grant is invalid or revoked.",
          "invalid_grant",
        );
      await db.query("UPDATE oauth_tokens SET revoked_at=now() WHERE id=$1", [
        grant.id,
      ]);
    }
    if (v.resource && v.resource !== grant.resource)
      throw new AppError(400, "Token resource mismatch.", "invalid_target");
    if (
      !(await one(
        db,
        "SELECT id FROM organization_members WHERE user_id=$1 AND organization_id=$2 AND active=true",
        [grant.user_id, grant.organization_id],
      ))
    )
      throw new AppError(
        400,
        "Organization membership is inactive.",
        "invalid_grant",
      );
    const access = token(),
      refresh = token();
    await db.query(
      "INSERT INTO oauth_tokens(access_hash,refresh_hash,client_id,user_id,organization_id,resource,expires_at,refresh_expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 hour',now()+interval '30 days')",
      [
        hash(access),
        hash(refresh),
        grant.client_id,
        grant.user_id,
        grant.organization_id,
        grant.resource,
      ],
    );
    return {
      access_token: access,
      refresh_token: refresh,
      expires_in: 3600,
      token_type: "Bearer",
      scope: "onboardflow",
    };
  });
}
