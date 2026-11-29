import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
import {
  authenticate,
  cookie,
  login,
  sessionCookie,
  portalActor,
  issueApiToken,
} from "@/lib/auth";
import { tenant, one, pool, audit, AppError, requireRole } from "@/lib/db";
import { hash, checkOrigin } from "@/lib/security";
import { json, failure, readJson, limitedBytes } from "@/lib/http";
import {
  onboard,
  getStatus,
  updateEntity,
  executeWorkflow,
  reconciliationPreview,
  saveExtractedFields,
} from "@/lib/workflows";
import {
  organizationContext,
  listOnboardings,
  overview,
  moduleRecords,
  documentContent,
  uploadDocument,
  invite,
  recordAction,
  updatePolicy,
  releaseAsset,
  internalApplication,
} from "@/lib/services";
import { consent, validateAuthorization } from "@/lib/oauth";
import { registerWorkspace } from "@/lib/registration";
import { MAX_UPLOAD_BYTES } from "@/lib/limits";
import { confirmJoiner, getJoinerAccounts } from "@/lib/joiner-accounts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
async function handle(
  req: Request,
  ctx: { params: Promise<{ path: string[] }> },
) {
  try {
    const parts = (await ctx.params).path;
    const [resource, id, sub] = parts;
    const method = req.method;
    const url = new URL(req.url);
    if (resource === "auth" && id === "register" && method === "POST") {
      checkOrigin(req);
      const result = await registerWorkspace(
        await readJson(req),
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local",
      );
      return json({ organization_id: result.organization_id }, 201, {
        "Set-Cookie": sessionCookie(result.session),
      });
    }
    if (resource === "auth" && id === "demo" && method === "POST") {
      checkOrigin(req);
      try {
        await authenticate(req);
        return json({ ok: true, reused: true });
      } catch (error) {
        if (!(error instanceof AppError) || error.status !== 401) throw error;
      }
      const suffix = randomUUID();
      const result = await registerWorkspace(
        {
          organization_name: `OnboardFlow Demo ${suffix.slice(0, 8)}`,
          full_name: "Demo Owner",
          email: `demo-${suffix}@demo.invalid`,
          password: randomBytes(32).toString("base64url"),
        },
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local",
        "demo",
      );
      return json({ ok: true, reused: false }, 201, {
        "Set-Cookie": sessionCookie(result.session),
      });
    }
    if (resource === "auth" && id === "login" && method === "POST") {
      checkOrigin(req);
      const p = z
        .object({ email: z.email(), password: z.string().max(500) })
        .strict()
        .parse(await readJson(req));
      const raw = await login(
        p.email,
        p.password,
        req.headers.get("x-forwarded-for")?.split(",")[0] || "local",
      );
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(raw) });
    }
    if (resource === "auth" && id === "logout" && method === "POST") {
      checkOrigin(req);
      const raw = cookie(req);
      if (raw)
        await pool.query(
          "UPDATE sessions SET revoked_at=now() WHERE token_hash=$1",
          [hash(raw)],
        );
      return json({ ok: true }, 200, {
        "Set-Cookie": "of_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      });
    }
    if (resource === "portal") {
      // Invitation credentials are sent in a header, never query strings or server logs.
      const a = await portalActor(req.headers.get("x-portal-token") || "");
      await checkEmployee(a, a.entityId!);
      const expectedEntity = req.headers.get("x-portal-entity-id");
      if (expectedEntity && expectedEntity !== a.entityId)
        throw new AppError(
          403,
          "This invitation does not match this employee portal.",
        );
      if (method !== "GET") checkOrigin(req);
      if (id === "document" && sub && method === "GET") {
        const d = await documentContent(a, z.uuid().parse(sub));
        return binary(d);
      }
      if (id === "application" && sub && method === "GET")
        return json(await internalApplication(a, sub));
      if (method === "GET")
        return json(await getStatus(a, { entity_id: a.entityId }));
      if (id === "upload" && method === "POST")
        return uploaded(req, a, a.entityId!);
      if (id === "action" && method === "POST") {
        const b = await readJson(req);
        return json(await recordAction(a, a.entityId!, b.action, b.data || {}));
      }
      if (method === "PATCH") {
        const b = await readJson(req);
        return json(await updateEntity(a, a.entityId!, b.revision, b.changes));
      }
      throw new AppError(404, "Portal operation not found.");
    }
    const a = await authenticate(req);
    if (resource === "context" && method === "GET")
      return json(await organizationContext(a));
    if (resource === "overview" && method === "GET")
      return json(await overview(a));
    if (resource === "entities") {
      if (!id && method === "GET")
        return json(
          await listOnboardings(a, {
            ...Object.fromEntries(url.searchParams),
            type: "employee",
          }),
        );
      if (!id && method === "POST") {
        const b = await readJson(req);
        const { type, ...input } = b;
        if (type !== "employee")
          throw new AppError(
            400,
            "Employee onboarding is the available workflow.",
          );
        return json(await onboard(a, "employee", input), 201);
      }
      const entityId = z.uuid().parse(id);
      await checkEmployee(a, entityId);
      if (sub === "accounts" && method === "GET")
        return json(await getJoinerAccounts(a, entityId));
      if (sub === "accounts" && method === "POST")
        return json(await confirmJoiner(a, entityId, await readJson(req)), 202);
      if (method === "GET")
        return json(await getStatus(a, { entity_id: entityId }));
      if (sub === "preview" && method === "POST") {
        const e = await getStatus(a, { entity_id: entityId });
        const b = await readJson(req);
        return json(reconciliationPreview(e.entity.type, b.changes || {}));
      }
      if (sub === "invite" && method === "POST")
        return json(await invite(a, entityId));
      if (sub === "action" && method === "POST") {
        const b = await readJson(req);
        return json(await recordAction(a, entityId, b.action, b.data || {}));
      }
      if (sub === "upload" && method === "POST")
        return uploaded(req, a, entityId);
      if (sub === "extract" && method === "POST") {
        const b = await readJson(req);
        return json(
          await saveExtractedFields(a, { entity_id: entityId, ...b }),
        );
      }
      if (method === "PATCH") {
        const b = z
          .object({
            revision: z.number().int().positive(),
            changes: z.record(z.string(), z.unknown()),
          })
          .strict()
          .parse(await readJson(req));
        return json(await updateEntity(a, entityId, b.revision, b.changes));
      }
    }
    if (resource === "modules" && id && method === "GET")
      return json(await moduleRecords(a, id));
    if (resource === "workflows" && id && method === "POST") {
      const workflowId = z.uuid().parse(id);
      const employee = await tenant(a, (db) =>
        one(
          db,
          "SELECT id FROM onboarding_workflows WHERE id=$1 AND entity_type='employee'",
          [workflowId],
        ),
      );
      if (!employee) throw new AppError(404, "Employee workflow not found.");
      return json(await executeWorkflow(a, workflowId));
    }
    if (resource === "documents" && id && method === "GET") {
      const documentId = z.uuid().parse(id);
      const employee = await tenant(a, (db) =>
        one(
          db,
          "SELECT d.id FROM documents d JOIN entities e ON e.id=d.entity_id WHERE d.id=$1 AND e.type='employee'",
          [documentId],
        ),
      );
      if (!employee) throw new AppError(404, "Employee document not found.");
      return binary(await documentContent(a, documentId));
    }
    if (resource === "policies" && id && method === "PATCH") {
      const b = await readJson(req);
      const policyId = z.uuid().parse(id);
      const employee = await tenant(a, (db) =>
        one(
          db,
          "SELECT id FROM organization_policies WHERE id=$1 AND entity_type='employee'",
          [policyId],
        ),
      );
      if (!employee) throw new AppError(404, "Employee policy not found.");
      return json(
        await updatePolicy(
          a,
          policyId,
          z.number().int().parse(b.version),
          b.configuration,
        ),
      );
    }
    if (resource === "assets" && id && sub === "release" && method === "POST")
      return json(await releaseAsset(a, z.uuid().parse(id)));
    if (resource === "assets" && !id && method === "POST") {
      requireRole(a, ["it"]);
      const raw = await readJson(req);
      const p = z
        .object({
          code: z.string().min(2).max(50),
          name: z.string().min(2).max(200),
          serial_number: z.string().min(2).max(100),
          category: z.enum(["engineering_laptop", "standard_laptop"]),
          location: z.string().min(2).max(200),
          specifications: z.record(z.string(), z.string().max(200)),
        })
        .strict()
        .parse(
          Object.fromEntries(
            Object.entries(raw).filter(
              ([k]) => !["model", "memory", "storage"].includes(k),
            ),
          ),
        );
      return tenant(a, async (db) => {
        const r = await one(
          db,
          "INSERT INTO assets(organization_id,code,name,serial_number,category,location,specifications,status) VALUES($1,$2,$3,$4,$5,$6,$7,'available') RETURNING id",
          [
            a.orgId,
            p.code,
            p.name,
            p.serial_number,
            p.category,
            p.location,
            JSON.stringify(p.specifications),
          ],
        );
        await audit(db, a, "asset.created", null, { asset_id: r!.id });
        return json(r, 201);
      });
    }
    if (resource === "access" && id && method === "PATCH") {
      requireRole(a, ["it"]);
      z.object({ status: z.literal("revoked") })
        .strict()
        .parse(await readJson(req));
      return tenant(a, async (db) => {
        const r = await one(
          db,
          "UPDATE access_grants SET status='revoked' WHERE id=$1 RETURNING employee_id,application_id",
          [z.uuid().parse(id)],
        );
        if (!r) throw new AppError(404, "Access grant not found.");
        await audit(db, a, "access.revoked", r.employee_id, {
          application_id: r.application_id,
        });
        return json({ revoked: true });
      });
    }
    if (resource === "notifications" && id && method === "PATCH") {
      requireRole(a, ["hr", "finance", "procurement"]);
      return tenant(a, async (db) => {
        const n = await one(
          db,
          "UPDATE notifications SET read_at=now() WHERE id=$1 RETURNING id",
          [z.uuid().parse(id)],
        );
        if (!n) throw new AppError(404, "Notification not found.");
        return json({ ok: true });
      });
    }
    if (resource === "tokens") {
      requireRole(a, []);
      if (method === "GET")
        return json(
          (
            await pool.query(
              "SELECT id,label,expires_at,revoked_at,created_at FROM api_tokens WHERE organization_id=$1 AND user_id=$2 ORDER BY created_at DESC",
              [a.orgId, a.userId],
            )
          ).rows,
        );
      if (method === "POST") {
        const b = z
          .object({ label: z.string().trim().min(1).max(100) })
          .strict()
          .parse(await readJson(req));
        const t = await issueApiToken(a, b.label);
        await tenant(a, (db) =>
          audit(db, a, "mcp.credential_issued", null, { token_id: t.id }),
        );
        return json(t, 201);
      }
      if (id && method === "DELETE") {
        await pool.query(
          "UPDATE api_tokens SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND organization_id=$3",
          [z.uuid().parse(id), a.userId, a.orgId],
        );
        return json({ ok: true });
      }
    }
    if (resource === "oauth" && id === "request" && method === "POST")
      return json(await validateAuthorization(await readJson(req)));
    if (resource === "oauth" && id === "consent" && method === "POST")
      return json(await consent(a, await readJson(req)));
    if (resource === "oauth" && id === "connections") {
      if (method === "GET")
        return json(
          (
            await pool.query(
              "SELECT t.id,c.name,t.expires_at,t.revoked_at,t.created_at FROM oauth_tokens t JOIN oauth_clients c ON c.id=t.client_id WHERE t.user_id=$1 AND t.organization_id=$2 ORDER BY t.created_at DESC LIMIT 50",
              [a.userId, a.orgId],
            )
          ).rows,
        );
      if (sub && method === "DELETE") {
        await pool.query(
          "UPDATE oauth_tokens SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND organization_id=$3",
          [z.uuid().parse(sub), a.userId, a.orgId],
        );
        return json({ ok: true });
      }
    }
    if (resource === "settings" && method === "PATCH") {
      requireRole(a, []);
      const p = z
        .object({
          name: z.string().min(2).max(200),
          email_domain: z.string().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
          address: z.string().max(1000),
        })
        .strict()
        .parse(await readJson(req));
      return tenant(a, async (db) => {
        await db.query(
          "UPDATE organizations SET name=$2,email_domain=$3,address=$4 WHERE id=$1",
          [a.orgId, p.name, p.email_domain, p.address],
        );
        await audit(db, a, "organization.updated", null, {
          fields: Object.keys(p),
        });
        return json({ ok: true });
      });
    }
    throw new AppError(404, "Operation not found.");
  } catch (e) {
    return failure(e);
  }
}
async function checkEmployee(a: Parameters<typeof onboard>[0], id: string) {
  const employee = await tenant(a, (db) =>
    one(db, "SELECT id FROM entities WHERE id=$1 AND type='employee'", [id]),
  );
  if (!employee) throw new AppError(404, "Employee profile not found.");
}
function binary(d: Record<string, any>) {
  return new Response(new Uint8Array(d.bytes), {
    headers: {
      "Content-Type": d.mime_type,
      "Content-Disposition": `attachment; filename="${d.filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
async function uploaded(
  req: Request,
  a: Parameters<typeof uploadDocument>[0],
  id: string,
) {
  const bytes = await limitedBytes(req, MAX_UPLOAD_BYTES + 128 * 1024);
  const data = await new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": req.headers.get("content-type") || "" },
  }).formData();
  const file = data.get("file");
  const kind = z.string().min(1).max(100).parse(data.get("kind"));
  if (!(file instanceof File))
    throw new AppError(400, "Choose a file to upload.");
  return json(
    await uploadDocument(a, id, kind, {
      name: file.name,
      type: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
    }),
    201,
  );
}
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
