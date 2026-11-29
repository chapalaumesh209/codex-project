import { authenticate } from "@/lib/auth";
import { mcpHandler } from "@/lib/mcp";
import { failure } from "@/lib/http";
import { AppError } from "@/lib/db";
import { origin, checkOrigin } from "@/lib/security";
export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
async function handle(req: Request) {
  try {
    const host = new URL(req.url).hostname,
      expected = new URL(origin()).hostname;
    if (
      host !== expected &&
      !(
        ["localhost", "127.0.0.1"].includes(host) &&
        ["localhost", "127.0.0.1"].includes(expected)
      )
    )
      throw new AppError(403, "Host is not allowed.");
    checkOrigin(req);
    const a = await authenticate(req, true);
    return mcpHandler(a).fetch(req);
  } catch (e) {
    if (e instanceof AppError && e.status === 401)
      return Response.json(
        { error: "Authentication required." },
        {
          status: 401,
          headers: {
            "WWW-Authenticate": `Bearer resource_metadata="${origin()}/.well-known/oauth-protected-resource/mcp"`,
            "Cache-Control": "no-store",
          },
        },
      );
    return failure(e);
  }
}
export const POST = handle;
export const GET = handle;
export const DELETE = handle;
