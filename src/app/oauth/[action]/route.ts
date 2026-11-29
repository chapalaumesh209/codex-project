import { registerClient, exchange, validateAuthorization } from "@/lib/oauth";
import { json, failure, readJson } from "@/lib/http";
import { pool } from "@/lib/db";
import { hash, origin } from "@/lib/security";
export const runtime = "nodejs";
export async function GET(
  req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  try {
    if ((await ctx.params).action !== "authorize")
      return json({ error: "Not found." }, 404);
    const url = new URL(req.url);
    await validateAuthorization(Object.fromEntries(url.searchParams));
    return Response.redirect(
      origin() + "/connect?" + url.searchParams.toString(),
      302,
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(
  req: Request,
  ctx: { params: Promise<{ action: string }> },
) {
  try {
    const { action } = await ctx.params;
    const input = req.headers.get("content-type")?.includes("application/json")
      ? await readJson(req)
      : Object.fromEntries(await req.formData());
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "local";
    if (action === "register")
      return json(await registerClient(input, ip), 201);
    if (action === "token") return json(await exchange(input, ip));
    if (action === "revoke") {
      await pool.query(
        "UPDATE oauth_tokens SET revoked_at=now() WHERE (access_hash=$1 OR refresh_hash=$1) AND client_id=$2",
        [hash(String(input.token || "")), String(input.client_id || "")],
      );
      return json({});
    }
    return json({ error: "Not found." }, 404);
  } catch (e) {
    const r = failure(e);
    const d = await r.json();
    return json(
      { error: d.code || "invalid_request", error_description: d.error },
      r.status,
    );
  }
}
