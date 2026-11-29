import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { SHIVA, DEMO_VENDOR } from "../src/lib/schemas";

// This opt-in check creates/updates synthetic records on the selected live site.
// Supply credentials privately through the environment. No database access is used.
const base = new URL(process.env.DEPLOYMENT_URL || "").origin;
assert.ok(base.startsWith("https://"), "DEPLOYMENT_URL must use HTTPS");
assert.ok(
  process.env.SMOKE_EMAIL && process.env.SMOKE_PASSWORD,
  "Supply SMOKE_EMAIL and SMOKE_PASSWORD securely",
);
const checks: string[] = [];
let cookie = "";
async function request(
  path: string,
  body?: unknown,
  method = "POST",
  extra: Record<string, string> = {},
) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : method,
    headers: {
      Origin: base,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...extra,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response;
}
function passed(label: string) {
  checks.push(label);
  console.log("PASS " + label);
}
const client = new Client({
  name: "OnboardFlow public submission acceptance",
  version: "1.0.0",
});
let tokens: any;
let oauthClientId = "";
try {
  assert.equal((await fetch(base + "/signup")).status, 200);
  assert.equal((await fetch(base + "/api/context")).status, 401);
  const unauthenticated = await fetch(base + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(unauthenticated.status, 401);
  assert.match(
    unauthenticated.headers.get("www-authenticate") || "",
    /oauth-protected-resource/,
  );
  passed("Public registration page and protected API/MCP authentication");
  const discovery = await (
    await request("/.well-known/oauth-protected-resource/mcp")
  ).json();
  assert.equal(discovery.resource, base + "/mcp");
  const metadata = await (
    await request("/.well-known/oauth-authorization-server")
  ).json();
  assert.equal(metadata.issuer, base);
  passed("Public HTTPS OAuth discovery uses the stable origin");
  const signedIn = await request("/api/auth/login", {
    email: process.env.SMOKE_EMAIL,
    password: process.env.SMOKE_PASSWORD,
  });
  const header = signedIn.headers.get("set-cookie") || "";
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  cookie = header.split(";")[0];
  const context = await (await request("/api/context")).json();
  assert.equal(context.actor.role, "owner");
  passed("Live browser-session sign-in with a Secure HttpOnly cookie");
  const registered = await (
    await request("/oauth/register", {
      client_name: "Synthetic public acceptance",
      redirect_uris: ["http://127.0.0.1:41991/callback"],
      token_endpoint_auth_method: "none",
    })
  ).json();
  oauthClientId = registered.client_id;
  const verifier = randomBytes(32).toString("base64url");
  const authorization = {
    client_id: registered.client_id,
    redirect_uri: registered.redirect_uris[0],
    response_type: "code",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: base + "/mcp",
    scope: "onboardflow",
    state: randomUUID(),
  };
  const approved = await (
    await request("/api/oauth/consent", authorization)
  ).json();
  const callback = new URL(approved.redirect);
  assert.equal(callback.searchParams.get("state"), authorization.state);
  tokens = await (
    await request("/oauth/token", {
      grant_type: "authorization_code",
      client_id: registered.client_id,
      redirect_uri: registered.redirect_uris[0],
      code: callback.searchParams.get("code"),
      code_verifier: verifier,
      resource: base + "/mcp",
    })
  ).json();
  assert.ok(tokens.access_token);
  await client.connect(
    new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      requestInit: {
        headers: { Authorization: "Bearer " + tokens.access_token },
      },
    }),
  );
  assert.equal((await client.listTools()).tools.length, 15);
  async function tool(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, "MCP tool failed: " + name);
    return (result.structuredContent as any).result;
  }
  assert.equal(
    (await tool("get_organization_context")).organization.id,
    context.organization.id,
  );
  passed(
    "Remote DCR, consent, PKCE and authenticated official SDK discovery of all 15 tools",
  );
  const shiva = await tool("onboard_employee", {
    ...SHIVA,
    idempotency_key: "public-submission-shiva-v1",
  });
  assert.equal(shiva.workflow.setup_status, "completed");
  assert.equal(shiva.workflow.status, "waiting_for_information");
  assert.equal(shiva.assets.length, 1);
  const generatedKinds = new Set(shiva.documents.map((d: any) => d.kind));
  for (const kind of [
    "offer_letter",
    "joining_letter",
    "welcome_letter",
    "confidentiality",
    "asset_acknowledgement",
    "employment_sheet",
  ])
    assert.ok(generatedKinds.has(kind));
  assert.equal(shiva.access.length, 3);
  assert.equal(shiva.payroll.length, 1);
  assert.equal(shiva.entity.profile.personal_email, undefined);
  assert.equal(
    (
      await tool("onboard_employee", {
        ...SHIVA,
        idempotency_key: "public-submission-shiva-v1",
      })
    ).entity.id,
    shiva.entity.id,
  );
  passed(
    "Flagship Shiva onboarding, deterministic policy outputs, asset reservation and idempotency",
  );
  const newDate =
    shiva.entity.profile.joining_date === "2026-12-20"
      ? "2026-12-15"
      : "2026-12-20";
  const revised = await tool("update_employee", {
    entity_id: shiva.entity.id,
    revision: shiva.entity.revision,
    changes: { joining_date: newDate },
  });
  assert.equal(revised.entity.profile.joining_date, newDate);
  assert.ok(revised.documents.length > shiva.documents.length);
  assert.equal(
    (await tool("get_onboarding_status", { entity_id: shiva.entity.id })).entity
      .profile.joining_date,
    newDate,
  );
  const pdf = await request("/api/documents/" + revised.documents[0].id);
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    "%PDF-",
  );
  assert.equal(
    (await fetch(base + "/api/documents/" + revised.documents[0].id)).status,
    401,
  );
  passed(
    "Editable profile persistence, versioned reconciliation and private PDF download",
  );
  const employeeInvite = await (
    await request("/api/entities/" + shiva.entity.id + "/invite", {})
  ).json();
  const employeeHeaders = {
    "x-portal-token": new URL(employeeInvite.url).hash.slice(1),
  };
  const employeePortal = await fetch(base + "/api/portal", {
    headers: employeeHeaders,
  });
  assert.equal(employeePortal.status, 200);
  assert.equal((await employeePortal.json()).entity.id, shiva.entity.id);
  const upload = new FormData();
  upload.set("kind", "education_record");
  upload.set(
    "file",
    new Blob(["Synthetic public acceptance education record"], {
      type: "text/plain",
    }),
    "synthetic-education.txt",
  );
  assert.equal(
    (
      await fetch(base + "/api/portal/upload", {
        method: "POST",
        headers: { ...employeeHeaders, Origin: base },
        body: upload,
      })
    ).status,
    201,
  );
  passed("Independent scoped employee portal and persistent private upload");
  const vendor = await tool("onboard_vendor", {
    ...DEMO_VENDOR,
    idempotency_key: "public-submission-vendor-v1",
  });
  assert.equal(vendor.entity.profile.payment_terms, "Net 30");
  assert.equal(vendor.entity.profile.bank_account_reference, "•••• 0001");
  assert.equal(
    vendor.documents.filter((d: any) => d.kind === "vendor_agreement").length,
    1,
  );
  for (const kind of ["bank_review", "tax_review"])
    await request("/api/entities/" + vendor.entity.id + "/action", {
      action: "review_vendor",
      data: {
        kind,
        status: "approved",
        evidence:
          "Automated synthetic acceptance exercise; no independent bank/tax verification.",
      },
    });
  const vendorInvite = await (
    await request("/api/entities/" + vendor.entity.id + "/invite", {})
  ).json();
  const vendorHeaders = {
    "x-portal-token": new URL(vendorInvite.url).hash.slice(1),
    Origin: base,
  };
  const currentVendor = await tool("get_onboarding_status", {
    entity_id: vendor.entity.id,
  });
  const agreement = currentVendor.documents.find(
    (d: any) => d.kind === "vendor_agreement",
  );
  const accepted = await (
    await request(
      "/api/portal/action",
      {
        action: "accept_document",
        data: {
          document_id: agreement.id,
          name: "Synthetic Vendor Representative",
          accepted: true,
        },
      },
      "POST",
      { ...vendorHeaders, Cookie: "" },
    )
  ).json();
  assert.equal(accepted.entity.status, "active");
  assert.equal(accepted.workflow.status, "completed");
  assert.equal(
    (
      await fetch(base + "/api/portal/document/" + revised.documents[0].id, {
        headers: vendorHeaders,
      })
    ).status,
    403,
  );
  passed(
    "Vendor agreement, masked banking data, explicit synthetic reviews, acceptance and scoped document access",
  );
  const other = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({
      organization_name: "Synthetic isolation acceptance",
      full_name: "Isolation Test Owner",
      email: `isolation-${randomUUID()}@example.com`,
      password: randomBytes(6).toString("base64url"),
    }),
  });
  assert.equal(other.status, 201);
  const otherCookie = other.headers.get("set-cookie")!.split(";")[0];
  const otherContext = await (
    await fetch(base + "/api/context", { headers: { Cookie: otherCookie } })
  ).json();
  assert.notEqual(otherContext.organization.id, context.organization.id);
  const otherProfiles = await (
    await fetch(base + "/api/entities", { headers: { Cookie: otherCookie } })
  ).json();
  assert.equal(otherProfiles.length, 0);
  assert.equal(
    (
      await fetch(base + "/api/entities/" + shiva.entity.id, {
        headers: { Cookie: otherCookie },
      })
    ).status,
    404,
  );
  passed(
    "Public signup accepts eight characters and creates a separate empty workspace with cross-organization access denied",
  );
  await request("/oauth/revoke", {
    client_id: registered.client_id,
    token: tokens.access_token,
  });
  const revoked = await fetch(base + "/mcp", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + tokens.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  assert.equal(revoked.status, 401);
  passed("OAuth revocation denies subsequent remote MCP requests");
  await mkdir(".local", { recursive: true });
  await writeFile(
    ".local/deployment-acceptance.json",
    JSON.stringify(
      {
        verified_at: new Date().toISOString(),
        origin: base,
        checks,
        entity_id: shiva.entity.id,
        vendor_id: vendor.entity.id,
        organization_id: context.organization.id,
        claude_connection_verified: false,
      },
      null,
      2,
    ),
  );
  console.log(
    `${checks.length} live acceptance checks passed. No Claude account connection is asserted.`,
  );
} finally {
  await client.close().catch(() => {});
  if (tokens)
    await request("/oauth/revoke", {
      client_id: oauthClientId,
      token: tokens.access_token,
    }).catch(() => {});
}
