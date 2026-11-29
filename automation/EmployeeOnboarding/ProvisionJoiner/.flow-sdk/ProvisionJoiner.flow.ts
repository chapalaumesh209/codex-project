// @decompiled-from ProvisionJoiner.flow sha256:07f3a3ac17e464919526d3eb346b4733ceb822488fe69fd696ff77a0c0d4e00f scripts=function fetch
import { flow, http, input, out, tmpl, types } from "@uipath/maestro-builder-sdk";

function provision(step: "microsoft" | "jira" | "github") {
  return http({
    method: "POST",
    managed: true,
    url: input("callbackUrl"),
    headers: { Authorization: tmpl`Bearer ${input("ticket")}` },
    contentType: "application/json",
    // runId, expiresAt and step have fixed alphabets validated by OnboardFlow.
    body: tmpl`{"run_id":"${input("runId")}","expires_at":"${input("expiresAt")}","step":"${step}"}`,
    retryCount: 2,
    timeout: "PT10S",
    returns: { status: "object" },
  });
}

export default flow("4705ac1e-eac1-4434-a343-0e196f8eb282")
  .schemaVersion("1.9")
  .name("ProvisionJoiner")
  .input({
    callbackUrl: types.string,
    runId: types.string,
    ticket: types.string,
    expiresAt: types.string,
  })
  .output({ microsoft: types.object, jira: types.object, github: types.object })
  .step("microsoft", provision("microsoft"))
  .step("jira", provision("jira"))
  .step("github", provision("github"))
  .return({
    microsoft: out("microsoft", "body.status"),
    jira: out("jira", "body.status"),
    github: out("github", "body.status"),
  })
  .build();
