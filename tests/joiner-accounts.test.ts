import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import {
  confirmJoiner,
  getJoinerAccounts,
  runProvisioningStep,
} from "../src/lib/joiner-accounts";
import { pool } from "../src/lib/db";
import { SHIVA } from "../src/lib/schemas";
import { onboard } from "../src/lib/workflows";
import { fixture } from "./fixture";

after(() => pool.end());

test("a confirmed experienced hire dispatches one UiPath run and retries only incomplete accounts", async (t) => {
  const { a } = await fixture();
  const employee = await onboard(a, "employee", {
    ...SHIVA,
    joining_date: "2026-01-01",
    idempotency_key: randomUUID(),
  });
  const employeeId = employee.entity.id;
  const outlookPlan = randomUUID(),
    teamsPlan = randomUUID(),
    sku = randomUUID();
  const graphId = randomUUID();
  const policy = {
    microsoft_skus: [sku],
    outlook_plan: outlookPlan,
    teams_plan: teamsPlan,
    usage_location: "IN",
    jira_group: "approved-jira-group",
    github_team: "engineering",
  };
  const values = {
    UIPATH_ONBOARDING_ORG_ID: a.orgId,
    ONBOARDING_ACCESS_POLICIES: JSON.stringify({
      "Product Engineer": { experienced: policy },
    }),
    APP_URL: "https://onboardflow.example.invalid",
    UIPATH_CALLBACK_SECRET: "synthetic-length-limited-callback-secret",
    UIPATH_ORGANIZATION: "synthetic",
    UIPATH_TENANT: "synthetic",
    UIPATH_FOLDER_KEY: randomUUID(),
    UIPATH_RELEASE_KEY: randomUUID(),
    UIPATH_CLIENT_ID: "synthetic-client",
    UIPATH_CLIENT_SECRET: "synthetic",
    ENTRA_TENANT_ID: randomUUID(),
    ENTRA_CLIENT_ID: "synthetic-client",
    ENTRA_CLIENT_SECRET: "synthetic",
    ATLASSIAN_DIRECTORY_ID: "synthetic",
    ATLASSIAN_SCIM_TOKEN: "synthetic",
    GITHUB_PROVISIONING_ORG: "synthetic",
    GITHUB_PROVISIONING_TOKEN: "synthetic",
  };
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, values);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const jobs: Array<{ runId: string; ticket: string; expiresAt: string }> = [];
  let graphCreated = false,
    graphLicensed = false,
    githubInvited = false,
    githubAccepted = false,
    jiraGroups = 0;
  let microsoftRequests = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const url = new URL(input);
      const body =
        typeof init.body === "string" ? JSON.parse(init.body) : undefined;
      if (
        url.pathname.endsWith("/connect/token") ||
        url.pathname.endsWith("/oauth2/v2.0/token")
      )
        return Response.json({ access_token: "synthetic" });
      if (url.pathname.endsWith(".StartJobs")) {
        const args = JSON.parse(body.startInfo.InputArguments);
        assert.deepEqual(Object.keys(args).sort(), [
          "callbackUrl",
          "expiresAt",
          "runId",
          "ticket",
        ]);
        jobs.push(args);
        return Response.json({ value: [{ Key: randomUUID() }] });
      }
      if (url.hostname === "graph.microsoft.com") {
        microsoftRequests++;
        if (url.pathname === "/v1.0/users") {
          assert.equal(body.employeeId, employee.entity.code);
          assert.equal(
            body.passwordProfile.forceChangePasswordNextSignIn,
            true,
          );
          graphCreated = true;
          return Response.json({ id: graphId });
        }
        if (url.pathname.endsWith("/assignLicense")) {
          assert.deepEqual(body.addLicenses, [{ skuId: sku }]);
          graphLicensed = true;
          return Response.json({});
        }
        if (!graphCreated) return new Response(null, { status: 404 });
        return Response.json({
          id: graphId,
          employeeId: employee.entity.code,
          usageLocation: "IN",
          accountEnabled: true,
          assignedPlans: graphLicensed
            ? [outlookPlan, teamsPlan].map((servicePlanId) => ({
                servicePlanId,
                capabilityStatus: "Enabled",
              }))
            : [],
        });
      }
      if (url.hostname === "api.atlassian.com") {
        if (url.searchParams.has("filter"))
          return Response.json({ Resources: [] });
        if (url.pathname.endsWith("/Users"))
          return Response.json({ id: "scim-user" });
        assert.equal(body.Operations[0].value[0].value, "scim-user");
        jiraGroups++;
        return new Response(null, { status: 204 });
      }
      assert.equal(url.hostname, "api.github.com");
      if (init.method === "PUT") githubInvited = true;
      if (!githubInvited) return new Response(null, { status: 404 });
      return Response.json({ state: githubAccepted ? "active" : "pending" });
    },
  );

  const confirm = {
    experience: "experienced",
    corporate_email: "new.employee@example.com",
    github_login: "synthetic",
  };
  await assert.rejects(
    () => confirmJoiner({ ...a, role: "it" }, employeeId, confirm),
    /role cannot/,
  );
  await assert.rejects(
    () =>
      confirmJoiner(a, employeeId, { ...confirm, experience: "entry_level" }),
    /no approved/,
  );
  const runs = await Promise.all([
    confirmJoiner(a, employeeId, confirm),
    confirmJoiner(a, employeeId, confirm),
  ]);
  assert.equal(runs[0].id, runs[1].id);
  assert.equal(jobs.length, 1);
  const job = jobs[0];
  const callback = (
    step: "microsoft" | "jira" | "github",
    args = jobs.at(-1)!,
  ) =>
    runProvisioningStep({
      step,
      run_id: args.runId,
      ticket: args.ticket,
      expires_at: Number(args.expiresAt),
    });
  await assert.rejects(
    () => callback("microsoft", { ...job, ticket: "0".repeat(64) }),
    /invalid or expired/,
  );
  await callback("microsoft");
  await callback("jira");
  assert.equal((await callback("github")).status.github.state, "pending");
  assert.equal((await getJoinerAccounts(a, employeeId)).run?.complete, false);

  githubAccepted = true;
  const previousMicrosoft = microsoftRequests;
  await confirmJoiner(a, employeeId, confirm);
  assert.equal(jobs.length, 2);
  await assert.rejects(() => callback("github", job), /not found/);
  await callback("microsoft");
  await callback("jira");
  await callback("github");
  assert.equal(microsoftRequests, previousMicrosoft);
  assert.equal(jiraGroups, 1);
  assert.equal((await getJoinerAccounts(a, employeeId)).run?.complete, true);
});
