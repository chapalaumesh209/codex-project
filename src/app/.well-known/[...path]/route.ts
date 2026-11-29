import { oauthMetadata } from "@/lib/oauth";
import { origin } from "@/lib/security";
import { json } from "@/lib/http";
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const path = (await ctx.params).path.join("/");
  if (path === "oauth-authorization-server") return json(oauthMetadata());
  if (
    path === "oauth-protected-resource" ||
    path === "oauth-protected-resource/mcp"
  )
    return json({
      resource: origin() + "/mcp",
      authorization_servers: [origin()],
      scopes_supported: ["onboardflow"],
      bearer_methods_supported: ["header"],
      resource_name: "OnboardFlow",
    });
  return json({ error: "Not found." }, 404);
}
