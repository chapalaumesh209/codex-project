import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { AppError, audit, one, requireRole, tenant, type Actor } from "./db";
import {
  accountPolicy,
  clientToken,
  github,
  jira,
  microsoft,
  setting,
  ProviderError,
  type AccountPolicy,
  type Joiner,
  type Outcome,
} from "./joiner-providers";

export const joinerConfirmation = z
  .object({
    experience: z.enum(["entry_level", "experienced"]),
    corporate_email: z.email().max(113).toLowerCase(),
    github_login: z
      .string()
      .trim()
      .toLowerCase()
      .max(39)
      .regex(/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/)
      .default(""),
  })
  .strict();

export const callbackInput = z
  .object({
    run_id: z.uuid(),
    expires_at: z.coerce.number().int().positive(),
    ticket: z.string().regex(/^[a-f0-9]{64}$/),
    step: z.enum(["microsoft", "jira", "github"]),
  })
  .strict();

const policyMap = z.record(
  z.string(),
  z
    .object({
      entry_level: accountPolicy.optional(),
      experienced: accountPolicy.optional(),
    })
    .strict(),
);
const products = ["outlook", "teams", "jira", "github"];
const finished = (outcome?: Outcome) =>
  outcome?.state === "provisioned" || outcome?.state === "not_required";

type Run = Omit<Joiner, "name" | "code"> & {
  id: string;
  employee_id: string;
  experience: z.infer<typeof joinerConfirmation>["experience"];
  confirmed_at: Date;
  status: Record<string, Outcome>;
  job_key: string | null;
  dispatch_until: Date | null;
  dispatch_finished: boolean;
};

function enabled(a: Actor) {
  return a.orgId === process.env.UIPATH_ONBOARDING_ORG_ID;
}

function publicRun(run: Run) {
  return {
    id: run.id,
    experience: run.experience,
    corporate_email: run.corporate_email,
    github_login: run.github_login,
    confirmed_at: run.confirmed_at,
    status: run.status,
    job_key: run.job_key,
    running:
      !run.dispatch_finished &&
      Boolean(run.dispatch_until && +run.dispatch_until > Date.now()),
    complete: products.every((key) => finished(run.status[key])),
  };
}

export async function getJoinerAccounts(a: Actor, employeeId: string) {
  requireRole(a, ["hr", "it", "reviewer"]);
  if (!enabled(a)) return { enabled: false, run: null };
  return tenant(a, async (db) => {
    const run = await one<Run>(
      db,
      "SELECT * FROM joiner_account_runs WHERE employee_id=$1",
      [employeeId],
    );
    return { enabled: true, run: run ? publicRun(run) : null };
  });
}

function signature(runId: string, expiration: number) {
  const secret = setting("UIPATH_CALLBACK_SECRET");
  if (secret.length < 32)
    throw new ProviderError(
      "UIPATH_CALLBACK_SECRET must be at least 32 characters.",
    );
  return createHmac("sha256", secret)
    .update(`joiner:${runId}:${expiration}`)
    .digest("hex");
}

async function dispatch(runId: string, expiration: number) {
  const origin = new URL(setting("APP_URL"));
  if (origin.protocol !== "https:")
    throw new ProviderError(
      "APP_URL must be public HTTPS for UiPath callbacks.",
    );
  const callbackUrl = new URL("/api/uipath/provision", origin).href;
  const ticket = signature(runId, expiration);
  const folder = z.uuid().parse(setting("UIPATH_FOLDER_KEY"));
  const release = z.uuid().parse(setting("UIPATH_RELEASE_KEY"));
  const org = encodeURIComponent(setting("UIPATH_ORGANIZATION"));
  const tenantName = encodeURIComponent(setting("UIPATH_TENANT"));
  const token = await clientToken(
    "https://cloud.uipath.com/identity_/connect/token",
    "UiPath",
    {
      client_id: setting("UIPATH_CLIENT_ID"),
      client_secret: setting("UIPATH_CLIENT_SECRET"),
      scope: "OR.Jobs",
    },
  );
  const response = await fetch(
    `https://cloud.uipath.com/${org}/${tenantName}/orchestrator_/odata/Jobs/UiPath.Server.Configuration.OData.StartJobs`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-UIPATH-FolderKey": folder,
      },
      body: JSON.stringify({
        startInfo: {
          ReleaseKey: release,
          Strategy: "ModernJobsCount",
          JobsCount: 1,
          InputArguments: JSON.stringify({
            callbackUrl,
            runId,
            ticket,
            expiresAt: String(expiration),
          }),
        },
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok)
    throw new ProviderError(`UiPath returned HTTP ${response.status}.`);
  const result = await response.json();
  const key = z.uuid().safeParse(result.value?.[0]?.Key);
  if (!key.success) throw new ProviderError("UiPath did not return a job key.");
  return key.data;
}

export async function confirmJoiner(
  a: Actor,
  employeeId: string,
  input: unknown,
) {
  requireRole(a, ["hr"]);
  if (!enabled(a))
    throw new AppError(
      503,
      "UiPath provisioning is unconfigured for this workspace.",
    );
  const details = joinerConfirmation.parse(input);
  const claim = await tenant(a, async (db) => {
    const employee = await one(
      db,
      `SELECT e.profile, p.name AS designation,
      o.email_domain, o.settings FROM entities e
      JOIN organization_policies p ON p.id=e.policy_id
      JOIN organizations o ON o.id=e.organization_id
      WHERE e.id=$1 AND e.type='employee' FOR UPDATE OF e`,
      [employeeId],
    );
    if (!employee) throw new AppError(404, "Employee not found.");
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: employee.settings?.timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (employee.profile.joining_date > today)
      throw new AppError(
        409,
        "Confirm the employee's start on or after their joining date.",
      );
    const [alias, domain] = details.corporate_email.split("@");
    if (
      domain !== employee.email_domain.toLowerCase() ||
      alias.length > 64 ||
      !/^[a-z0-9][a-z0-9._-]*$/.test(alias)
    )
      throw new AppError(
        400,
        "Use an approved Microsoft sign-in address on this workspace's domain.",
      );

    let run = await one<Run>(
      db,
      "SELECT * FROM joiner_account_runs WHERE employee_id=$1 FOR UPDATE",
      [employeeId],
    );
    if (!run) {
      let policy: AccountPolicy | undefined;
      try {
        const policies = policyMap.parse(
          JSON.parse(setting("ONBOARDING_ACCESS_POLICIES")),
        );
        const designationPolicy = Object.hasOwn(policies, employee.designation)
          ? policies[employee.designation]
          : policies["*"];
        policy = designationPolicy?.[details.experience];
      } catch {
        throw new AppError(
          503,
          "The provisioning access policies need administrator configuration.",
        );
      }
      if (!policy)
        throw new AppError(
          422,
          "There is no approved provisioning policy for this designation and experience.",
        );
      if (policy.github_team && !details.github_login)
        throw new AppError(
          422,
          "Enter the employee’s verified GitHub username for this access policy.",
        );
      run = await one<Run>(
        db,
        `INSERT INTO joiner_account_runs
        (organization_id,employee_id,confirmed_by,experience,corporate_email,github_login,policy)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING *`,
        [
          a.orgId,
          employeeId,
          a.userId,
          details.experience,
          details.corporate_email,
          details.github_login,
          JSON.stringify(policy),
        ],
      );
      if (!run)
        throw new AppError(
          409,
          "This corporate address has already been assigned.",
        );
      await audit(db, a, "employee.joining_confirmed", employeeId, {
        provisioning_run: run.id,
      });
    }
    if (
      run.corporate_email !== details.corporate_email ||
      run.github_login !== details.github_login ||
      run.experience !== details.experience
    )
      throw new AppError(
        409,
        "The approved account identity differs from the recorded confirmation.",
      );
    const view = publicRun(run);
    if (view.complete || view.running) return { run: view, expiry: null };
    const previousExpiry = run.dispatch_until
      ? Math.floor(+run.dispatch_until / 1000)
      : 0;
    const expiry = Math.max(
      Math.floor(Date.now() / 1000) + 900,
      previousExpiry + 1,
    );
    const next = await one<Run>(
      db,
      `UPDATE joiner_account_runs
      SET dispatch_until=to_timestamp($2), dispatch_finished=false, job_key=NULL WHERE id=$1 RETURNING *`,
      [run.id, expiry],
    );
    return { run: publicRun(next!), expiry };
  });
  const { expiry } = claim;
  if (!expiry) return claim.run;
  let key;
  try {
    key = await dispatch(claim.run.id, expiry);
  } catch (error) {
    await tenant(a, (db) =>
      audit(db, a, "uipath.dispatch_unconfirmed", employeeId, {
        provisioning_run: claim.run.id,
      }),
    );
    const reason = error instanceof ProviderError ? " " + error.message : "";
    throw new AppError(
      502,
      "UiPath did not confirm job submission. Check Orchestrator before retrying after the 15-minute dispatch window." +
        reason,
    );
  }
  return tenant(a, async (db) => {
    const row = await one<Run>(
      db,
      `UPDATE joiner_account_runs SET job_key=$2
      WHERE id=$1 AND dispatch_until=to_timestamp($3) RETURNING *`,
      [claim.run.id, key, expiry],
    );
    await audit(db, a, "uipath.job_submitted", employeeId, {
      provisioning_run: claim.run.id,
      job_key: key,
    });
    return row ? publicRun(row) : claim.run;
  });
}

export async function runProvisioningStep(
  input: z.infer<typeof callbackInput>,
) {
  const orgId = z.uuid().safeParse(process.env.UIPATH_ONBOARDING_ORG_ID);
  if (
    !orgId.success ||
    input.expires_at <= Date.now() / 1000 ||
    !timingSafeEqual(
      Buffer.from(input.ticket, "hex"),
      Buffer.from(signature(input.run_id, input.expires_at), "hex"),
    )
  )
    throw new AppError(401, "The UiPath ticket is invalid or expired.");
  const actor: Actor = {
    orgId: orgId.data,
    role: "automation",
    userId: "uipath",
    source: "uipath",
  };
  return tenant(actor, async (db) => {
    const joiner = await one<Run & Joiner>(
      db,
      `SELECT r.*, e.name, e.code
      FROM joiner_account_runs r JOIN entities e ON e.id=r.employee_id AND e.type='employee'
      WHERE r.id=$1 AND r.dispatch_until=to_timestamp($2) FOR UPDATE OF r`,
      [input.run_id, input.expires_at],
    );
    if (!joiner) throw new AppError(404, "Provisioning run not found.");
    const keys =
      input.step === "microsoft" ? ["outlook", "teams"] : [input.step];
    const previous = Object.fromEntries(
      keys
        .filter((key) => joiner.status[key])
        .map((key) => [key, joiner.status[key]]),
    );
    if (
      keys.every((key) => finished(previous[key])) ||
      joiner.dispatch_finished
    ) {
      if (input.step === "github" && !joiner.dispatch_finished)
        await db.query(
          "UPDATE joiner_account_runs SET dispatch_finished=true WHERE id=$1",
          [joiner.id],
        );
      return { status: previous };
    }

    let result: Record<string, Outcome>;
    try {
      result =
        input.step === "microsoft"
          ? await microsoft(joiner)
          : {
              [input.step]: await (input.step === "jira" ? jira : github)(
                joiner,
              ),
            };
    } catch (error) {
      result = Object.fromEntries(
        keys.map((key) => [
          key,
          {
            state: "failed",
            detail:
              error instanceof ProviderError
                ? error.message
                : "The provider returned an invalid response.",
          },
        ]),
      );
    }
    for (const key of keys)
      if (finished(previous[key])) result[key] = previous[key];
    await db.query(
      `UPDATE joiner_account_runs SET status=status || $2::jsonb,
      dispatch_finished=$3 WHERE id=$1`,
      [joiner.id, JSON.stringify(result), input.step === "github"],
    );
    await audit(db, actor, "uipath.provisioning_step", joiner.employee_id, {
      provisioning_run: joiner.id,
      provider: input.step,
      status: result,
    });
    return { status: result };
  });
}
