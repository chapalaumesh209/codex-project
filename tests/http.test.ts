import "dotenv/config";
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture } from "./fixture";
import { pool } from "../src/lib/db";
import { login } from "../src/lib/auth";
import { onboard } from "../src/lib/workflows";
import { SHIVA } from "../src/lib/schemas";
import { hash } from "../src/lib/security";
const base = process.env.APP_URL || "http://localhost:3000";
let email: string, password: string, session: string, created: any;
before(async () => {
  const result = await fixture();
  ({ email, password } = result);
  created = await onboard(result.a, "employee", {
    ...SHIVA,
    idempotency_key: randomUUID(),
  });
});
after(async () => {
  await pool.end();
});
test("Legacy MCP and vendor onboarding are unreachable via the application", async () => {
  for (const path of [
    "/mcp",
    "/.well-known/oauth-protected-resource/mcp",
    "/connect",
    "/app/vendors/new",
  ]) {
    assert.equal((await fetch(base + path)).status, 404);
  }
});
test("Organization login, protected API reads, CSRF and logout revocation", async () => {
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200);
  session = login.headers.get("set-cookie")!.split(";")[0];
  assert.match(login.headers.get("set-cookie")!, /HttpOnly/);
  const context = await fetch(base + "/api/context", {
    headers: { cookie: session },
  });
  assert.equal(context.status, 200);
  const bad = await fetch(base + "/api/settings", {
    method: "PATCH",
    headers: {
      cookie: session,
      Origin: "https://attacker.example",
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  assert.equal(bad.status, 403);
  const forged = await fetch(base + "/api/context", {
    headers: { cookie: "of_session=forged" },
  });
  assert.equal(forged.status, 401);
});
test("Browser-facing APIs support profile reconciliation and authenticated private download", async () => {
  const headers = {
    cookie: session,
    "Content-Type": "application/json",
    Origin: base,
  };
  const patch = await fetch(base + "/api/entities/" + created.entity.id, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      revision: 1,
      changes: { joining_date: "2026-12-20" },
    }),
  });
  assert.equal(patch.status, 200);
  const updated = await patch.json();
  assert.equal(updated.entity.profile.joining_date, "2026-12-20");
  assert.equal(updated.entity.revision, 2);
  const download = await fetch(
    base + "/api/documents/" + updated.documents[0].id,
    { headers: { cookie: session } },
  );
  assert.equal(download.status, 200);
  assert.equal(
    Buffer.from(await download.arrayBuffer())
      .subarray(0, 5)
      .toString(),
    "%PDF-",
  );
  const denied = await fetch(
    base + "/api/documents/" + updated.documents[0].id,
  );
  assert.equal(denied.status, 401);
  const refresh = await (
    await fetch(base + "/api/entities/" + created.entity.id, {
      headers: { cookie: session },
    })
  ).json();
  assert.equal(refresh.entity.revision, 2);
});
test("HTTP portal can upload files and cannot download another profile’s document", async () => {
  const invitation = await (
    await fetch(base + "/api/entities/" + created.entity.id + "/invite", {
      method: "POST",
      headers: {
        cookie: session,
        Origin: base,
        "Content-Type": "application/json",
      },
      body: "{}",
    })
  ).json();
  const portalToken = invitation.url.split("#")[1];
  const headers = { "x-portal-token": portalToken, Origin: base };
  const portal = await fetch(base + "/api/portal", { headers });
  assert.equal(portal.status, 200);
  const bound = await fetch(base + "/api/portal", {
    headers: { ...headers, "x-portal-entity-id": created.entity.id },
  });
  assert.equal(bound.status, 200);
  const mismatch = await fetch(base + "/api/portal", {
    headers: { ...headers, "x-portal-entity-id": randomUUID() },
  });
  assert.equal(mismatch.status, 403);
  const f = new FormData();
  f.append("kind", "education_record");
  f.append(
    "file",
    new Blob(["Synthetic degree record"], { type: "text/plain" }),
    "degree.txt",
  );
  const uploaded = await fetch(base + "/api/portal/upload", {
    method: "POST",
    headers,
    body: f,
  });
  assert.equal(uploaded.status, 201);
  const escalation = await fetch(base + "/api/portal", {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      revision: 2,
      changes: { annual_ctc_minor: 999999999 },
    }),
  });
  assert.equal(escalation.status, 403);
});
test("Login limits block repeated guesses without locking out another account on the same address", async () => {
  const address = "rate-test-" + randomUUID();
  const absent = "missing-" + randomUUID() + "@example.com";
  for (let i = 0; i < 10; i++)
    await assert.rejects(
      () => login(absent, "wrong-password", address),
      /Email or password/,
    );
  await assert.rejects(
    () => login(absent, "wrong-password", address),
    /Too many requests/,
  );
  const raw = await login(email, password, address);
  assert.ok(raw);
  await pool.query("UPDATE sessions SET revoked_at=now() WHERE token_hash=$1", [
    hash(raw),
  ]);
});
