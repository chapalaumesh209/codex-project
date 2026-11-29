import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

const deployment = new URL(process.env.DEPLOYMENT_URL || "");
assert.equal(deployment.protocol, "https:", "DEPLOYMENT_URL must use HTTPS");
const base = deployment.origin;
const runId = randomUUID();
const createWorkspace = process.env.SMOKE_CREATE_WORKSPACE === "true";
const email = createWorkspace
  ? `onboardflow-smoke-${runId}@example.com`
  : process.env.SMOKE_EMAIL;
const password = createWorkspace
  ? randomBytes(24).toString("base64url")
  : process.env.SMOKE_PASSWORD;
assert.ok(
  email && password,
  "Use a synthetic owner account or enable SMOKE_CREATE_WORKSPACE.",
);

let cookie = "";
async function request(path: string, expected: number, body?: unknown) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST",
    redirect: "manual",
    headers: {
      Origin: base,
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, expected, path);
  return response;
}

await request("/login", 200);
await request("/api/context", 401);
await request("/mcp", 404);
await request("/app/vendors/new", 404);
await request("/api/uipath/provision", 400, {});

const login = createWorkspace
  ? await request("/api/auth/register", 201, {
      organization_name: `Synthetic deployment verification ${runId.slice(0, 8)}`,
      full_name: "Verification Owner",
      email,
      password,
    })
  : await request("/api/auth/login", 200, { email, password });
const session = login.headers.get("set-cookie") || "";
assert.match(session, /HttpOnly/);
assert.match(session, /Secure/);
cookie = session.split(";")[0];

try {
  const context = await (await request("/api/context", 200)).json();
  assert.equal(context.actor.role, "owner");
  assert.ok(
    context.policies.every(
      (policy: { entity_type: string }) => policy.entity_type === "employee",
    ),
  );
  const designation = process.env.SMOKE_DESIGNATION || "Product Engineer";
  const joiningDate = new Date().toISOString().slice(0, 10);
  const employee = {
    type: "employee",
    full_name: `Synthetic Verification Joiner ${runId.slice(0, 8)}`,
    designation,
    joining_date: joiningDate,
    location: process.env.SMOKE_LOCATION || "Hyderabad",
    annual_ctc_minor: 120000000,
    compensation_approval_reference: "SYNTHETIC-DEPLOYMENT-VERIFICATION",
    idempotency_key: runId,
  };
  const created = await (await request("/api/entities", 201, employee)).json();
  const replay = await (await request("/api/entities", 201, employee)).json();
  assert.equal(replay.entity.id, created.entity.id);
  const entity = await (
    await request(`/api/entities/${created.entity.id}`, 200)
  ).json();
  assert.equal(entity.entity.name, employee.full_name);
  assert.ok(entity.steps.length > 0);
  const accounts = await (
    await request(`/api/entities/${created.entity.id}/accounts`, 200)
  ).json();
  assert.equal(accounts.run, null);
  if (entity.documents.length > 0) {
    const pdf = await request(`/api/documents/${entity.documents[0].id}`, 200);
    assert.equal(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 5)
        .toString(),
      "%PDF-",
    );
  }
  console.log(
    "Passed: HTTPS session, employee write/read and replay, work-account status, and retired-route checks.",
  );
  console.log(
    `Synthetic workspace ${context.organization.id}, employee ${created.entity.id}. No external provisioning was triggered.`,
  );
} finally {
  await request("/api/auth/logout", 200, {});
  await request("/api/context", 401);
}
