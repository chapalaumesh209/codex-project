import "dotenv/config";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerWorkspace } from "../src/lib/registration";
import { authenticate } from "../src/lib/auth";
import { hash, passwordValid } from "../src/lib/security";
import { pool, tenant, one } from "../src/lib/db";
import { organizationContext, listOnboardings } from "../src/lib/services";
const base = process.env.APP_URL || "http://localhost:3000";
const input = () => ({
  organization_name: "Synthetic registration test",
  full_name: "Test Workspace Owner",
  email: `signup-${randomUUID()}@example.com`,
  password: "Synthetic-Workspace-Password-2026!",
});
after(async () => {
  await pool.end();
});
test("Registration atomically creates an isolated usable workspace and authenticated owner session", async () => {
  const p = input();
  const result = await registerWorkspace(p, randomUUID());
  const a = await authenticate(
    new Request(base + "/api/context", {
      headers: { cookie: "of_session=" + result.session },
    }),
  );
  assert.equal(a.orgId, result.organization_id);
  assert.equal(a.role, "owner");
  const context = await organizationContext(a);
  assert.equal(
    (context.organization as { name: string }).name,
    p.organization_name,
  );
  assert.equal(context.policies.length, 6);
  assert.ok(context.policies.every(policy => policy.entity_type === "employee"));
  assert.equal(context.departments.length, 6);
  assert.equal((await listOnboardings(a, {})).length, 0);
  await tenant(a, async (db) => {
    assert.equal(
      (await one(
        db,
        "SELECT count(*)::int AS total FROM assets WHERE status='available'",
      ))!.total,
      10,
    );
    assert.equal(
      (await one(
        db,
        "SELECT count(*)::int AS total FROM assets WHERE status='assigned'",
      ))!.total,
      0,
    );
    assert.match(
      (await one(
        db,
        "SELECT body FROM document_templates WHERE kind='offer_letter'",
      ))!.body,
      /\{\{organization\}\}/,
    );
  });
  const user = (
    await pool.query("SELECT password_hash FROM users WHERE id=$1", [a.userId])
  ).rows[0];
  assert.notEqual(user.password_hash, p.password);
  assert.ok(passwordValid(p.password, user.password_hash));
  const session = (
    await pool.query("SELECT token_hash FROM sessions WHERE user_id=$1", [
      a.userId,
    ])
  ).rows[0];
  assert.equal(session.token_hash, hash(result.session));
  const other = await registerWorkspace(input(), randomUUID());
  await tenant(a, async (db) =>
    assert.equal(
      (
        await db.query("SELECT id FROM organizations WHERE id=$1", [
          other.organization_id,
        ])
      ).rowCount,
      0,
    ),
  );
});
test("Duplicate email rolls back the new workspace and leaves the original password intact", async () => {
  const p = input();
  await registerWorkspace(p, randomUUID());
  const before = (
    await pool.query("SELECT count(*)::int AS total FROM organizations")
  ).rows[0].total;
  await assert.rejects(
    registerWorkspace(
      {
        ...p,
        email: p.email.toUpperCase(),
        password: "A-Different-Password-2026!",
      },
      randomUUID(),
    ),
    (e: any) => e.status === 409,
  );
  assert.equal(
    (await pool.query("SELECT count(*)::int AS total FROM organizations"))
      .rows[0].total,
    before,
  );
  assert.ok(
    passwordValid(
      p.password,
      (
        await pool.query("SELECT password_hash FROM users WHERE email=$1", [
          p.email,
        ])
      ).rows[0].password_hash,
    ),
  );
});
test("Public HTTP signup rejects forged origins and returns a private HttpOnly session on success", async () => {
  const p = input();
  const bad = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://attacker.example",
    },
    body: JSON.stringify(p),
  });
  assert.equal(bad.status, 403);
  const good = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      "x-forwarded-for": `test-signup-${randomUUID()}`,
    },
    body: JSON.stringify(p),
  });
  assert.equal(good.status, 201, await good.clone().text());
  assert.match(good.headers.get("set-cookie") || "", /HttpOnly/);
  const context = await fetch(base + "/api/context", {
    headers: { cookie: good.headers.get("set-cookie")!.split(";")[0] },
  });
  assert.equal(context.status, 200);
  assert.equal((await context.json()).organization.name, p.organization_name);
});
test("Registration rejects role overrides, short passwords and closed registration", async () => {
  await assert.rejects(
    registerWorkspace({ ...input(), role: "owner" }, randomUUID()),
  );
  await assert.rejects(
    registerWorkspace({ ...input(), password: "short" }, randomUUID()),
  );
  const previous = process.env.PUBLIC_SIGNUP_ENABLED;
  try {
    process.env.PUBLIC_SIGNUP_ENABLED = "false";
    await assert.rejects(
      registerWorkspace(input(), randomUUID()),
      (e: any) => e.status === 403,
    );
  } finally {
    if (previous === undefined) delete process.env.PUBLIC_SIGNUP_ENABLED;
    else process.env.PUBLIC_SIGNUP_ENABLED = previous;
  }
});

test("Public registration accepts exactly eight characters, rejects seven, and signs the new account in", async () => {
  const p = { ...input(), password: "Eight123" };
  const headers = {
    "Content-Type": "application/json",
    Origin: base,
    "x-forwarded-for": "password-boundary-" + randomUUID(),
  };
  const bad = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers,
    body: JSON.stringify({ ...p, password: "Seven12" }),
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get("set-cookie"), null);
  const created = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers,
    body: JSON.stringify(p),
  });
  assert.equal(created.status, 201, await created.clone().text());
  const signedIn = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: p.email, password: p.password }),
  });
  assert.equal(signedIn.status, 200);
  const c = await fetch(base + "/api/context", {
    headers: { cookie: signedIn.headers.get("set-cookie")!.split(";")[0] },
  });
  assert.equal(
    (await c.json()).organization.id,
    (await created.json()).organization_id,
  );
});
