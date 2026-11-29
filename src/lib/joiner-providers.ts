import { randomBytes } from "node:crypto";
import { z } from "zod";

export const accountPolicy = z
  .object({
    microsoft_skus: z.array(z.uuid()).min(1).max(5),
    outlook_plan: z.uuid(),
    teams_plan: z.uuid(),
    usage_location: z.string().regex(/^[A-Z]{2}$/),
    jira_group: z
      .string()
      .regex(/^[\w-]+$/)
      .optional(),
    github_team: z
      .string()
      .regex(/^[\w-]+$/)
      .optional(),
  })
  .strict();

export type AccountPolicy = z.infer<typeof accountPolicy>;
export type Joiner = {
  code: string;
  name: string;
  corporate_email: string;
  github_login: string;
  policy: AccountPolicy;
};
export type Outcome = {
  state:
    "provisioned" | "pending" | "failed" | "manual_review" | "not_required";
  detail: string;
};
export class ProviderError extends Error {}

export function setting(name: string) {
  const value = process.env[name];
  if (!value) throw new ProviderError(`${name} is unconfigured.`);
  return value;
}

async function request(
  url: string,
  provider: string,
  options: RequestInit = {},
  allowed: number[] = [],
) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new ProviderError(
      `${provider} request timed out or could not connect.`,
    );
  }
  if (!response.ok && !allowed.includes(response.status))
    throw new ProviderError(`${provider} returned HTTP ${response.status}.`);
  return response;
}

export async function clientToken(
  url: string,
  provider: string,
  values: Record<string, string>,
) {
  const response = await request(url, provider, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "client_credentials", ...values }),
  });
  const value = await response.json();
  if (typeof value.access_token !== "string")
    throw new ProviderError(`${provider} did not return an access token.`);
  return value.access_token as string;
}

function api(
  base: string,
  provider: string,
  token: string,
  contentType = "application/json",
) {
  return (path: string, method = "GET", body?: unknown, allowed?: number[]) =>
    request(
      base + path,
      provider,
      {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": contentType,
          Accept:
            provider === "GitHub"
              ? "application/vnd.github+json"
              : "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      allowed,
    );
}

const success = (detail: string): Outcome => ({ state: "provisioned", detail });
const pending = (detail: string): Outcome => ({ state: "pending", detail });
const review = (detail: string): Outcome => ({
  state: "manual_review",
  detail,
});

export async function microsoft(
  joiner: Joiner,
): Promise<Record<string, Outcome>> {
  const tenant = z.uuid().parse(setting("ENTRA_TENANT_ID"));
  const token = await clientToken(
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    "Microsoft",
    {
      client_id: setting("ENTRA_CLIENT_ID"),
      client_secret: setting("ENTRA_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
    },
  );
  const graph = api("https://graph.microsoft.com/v1.0", "Microsoft", token);
  const userPath = "/users/" + encodeURIComponent(joiner.corporate_email);
  const read = () =>
    graph(
      userPath +
        "?$select=id,employeeId,accountEnabled,usageLocation,assignedLicenses,assignedPlans",
      "GET",
      undefined,
      [404],
    );
  const existing = await read();
  let user;
  if (existing.status === 404) {
    const result = await graph("/users", "POST", {
      accountEnabled: true,
      displayName: joiner.name,
      mailNickname: joiner.corporate_email.split("@")[0],
      userPrincipalName: joiner.corporate_email,
      employeeId: joiner.code,
      usageLocation: joiner.policy.usage_location,
      passwordProfile: {
        password: "Aa1!" + randomBytes(24).toString("base64url"),
        forceChangePasswordNextSignIn: true,
      },
    });
    user = await result.json();
  } else {
    user = await existing.json();
    if (
      user.employeeId !== joiner.code ||
      user.accountEnabled !== true ||
      user.usageLocation !== joiner.policy.usage_location
    ) {
      const outcome = review(
        "The Microsoft identity or usage location needs IT verification.",
      );
      return { outlook: outcome, teams: outcome };
    }
  }
  const assigned = new Set(
    (user.assignedLicenses ?? []).map((item: { skuId: string }) =>
      item.skuId.toLowerCase(),
    ),
  );
  const addLicenses = [
    ...new Set(joiner.policy.microsoft_skus.map((id) => id.toLowerCase())),
  ]
    .filter((sku) => !assigned.has(sku))
    .map((skuId) => ({ skuId }));
  if (addLicenses.length) {
    await graph(
      "/users/" + z.uuid().parse(user.id) + "/assignLicense",
      "POST",
      { addLicenses, removeLicenses: [] },
    );
  }
  const latest = await read();
  const plans =
    latest.status === 404 ? [] : ((await latest.json()).assignedPlans ?? []);
  const active = new Set(
    plans
      .filter(
        (item: { capabilityStatus: string }) =>
          item.capabilityStatus === "Enabled",
      )
      .map((item: { servicePlanId: string }) =>
        item.servicePlanId.toLowerCase(),
      ),
  );
  return {
    outlook: active.has(joiner.policy.outlook_plan.toLowerCase())
      ? success("Exchange Online service plan is enabled.")
      : pending("Waiting for the Exchange Online service plan."),
    teams: active.has(joiner.policy.teams_plan.toLowerCase())
      ? success("Teams service plan is enabled.")
      : pending("Waiting for the Teams service plan."),
  };
}

export async function jira(joiner: Joiner): Promise<Outcome> {
  if (!joiner.policy.jira_group)
    return {
      state: "not_required",
      detail: "The approved policy omits Jira access.",
    };
  const directory = encodeURIComponent(setting("ATLASSIAN_DIRECTORY_ID"));
  const scim = api(
    `https://api.atlassian.com/scim/directory/${directory}`,
    "Atlassian",
    setting("ATLASSIAN_SCIM_TOKEN"),
    "application/scim+json",
  );
  const lookup = await scim(
    "/Users?filter=" +
      encodeURIComponent(`userName eq "${joiner.corporate_email}"`),
  );
  const users = (await lookup.json()).Resources;
  if (!Array.isArray(users))
    throw new ProviderError("Atlassian returned an invalid user listing.");
  if (
    users.length > 1 ||
    (users.length === 1 &&
      (users[0].externalId !== joiner.code || users[0].active !== true))
  )
    return review("The Atlassian identity needs IT verification.");
  const user =
    users[0] ??
    (await (
      await scim("/Users", "POST", {
        schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
        userName: joiner.corporate_email,
        externalId: joiner.code,
        displayName: joiner.name,
        emails: [
          { value: joiner.corporate_email, primary: true, type: "work" },
        ],
        active: true,
      })
    ).json());
  if (!user.id)
    throw new ProviderError("Atlassian did not return a user identifier.");
  const group = "/Groups/" + encodeURIComponent(joiner.policy.jira_group);
  if (
    !(user.groups ?? []).some(
      (entry: { value: string }) => entry.value === joiner.policy.jira_group,
    )
  ) {
    await scim(group, "PATCH", {
      schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
      Operations: [{ op: "add", path: "members", value: [{ value: user.id }] }],
    });
  }
  return success("Assigned to the approved Jira access group.");
}

export async function github(joiner: Joiner): Promise<Outcome> {
  if (!joiner.policy.github_team)
    return {
      state: "not_required",
      detail: "The approved policy omits GitHub access.",
    };
  const org = encodeURIComponent(setting("GITHUB_PROVISIONING_ORG"));
  const gh = api(
    "https://api.github.com",
    "GitHub",
    setting("GITHUB_PROVISIONING_TOKEN"),
  );
  const path = `/orgs/${org}/teams/${encodeURIComponent(joiner.policy.github_team)}/memberships/${encodeURIComponent(joiner.github_login)}`;
  const current = await gh(path, "GET", undefined, [404]);
  const member =
    current.status === 404
      ? await (await gh(path, "PUT", { role: "member" })).json()
      : await current.json();
  if (member.state === "active")
    return success("Approved GitHub team membership is active.");
  if (member.state === "pending")
    return pending("Waiting for the employee to accept the GitHub invitation.");
  throw new ProviderError("GitHub returned an unknown membership state.");
}
