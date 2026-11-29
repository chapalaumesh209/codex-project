# Employee accounts with UiPath

On the employee profile, HR or an owner selects entry-level or experienced, enters the approved corporate sign-in and, where applicable, the verified GitHub username, and chooses **Confirm joining and provision accounts**. The joining date must have arrived in the workspace’s time zone. HTTP clients with a supported organization session can call `POST /api/entities/<employee-id>/accounts` with the same confirmation data.

OnboardFlow records the approval and the designation and experience policy in PostgreSQL before it submits the **ProvisionJoiner** Maestro job. UiPath calls three server-side provisioning steps with a 15-minute ticket bound to that run. UiPath receives an opaque run ID and statuses. Employee identity, provider credentials, compensation, and documents stay out of the Flow payload.

| Step | Result shown in OnboardFlow |
| --- | --- |
| Outlook and Teams | Microsoft Entra identity created or matched to the employee record. The approved Microsoft 365 licenses are assigned and each service plan is checked. Mailbox availability may follow service-plan activation. |
| Jira | Atlassian SCIM identity created or matched to the employee record and assigned to the approved Jira access group. |
| GitHub | The approved GitHub team membership is requested for the verified GitHub username. An unaccepted invitation remains pending. |

Identity conflicts require IT review. To recheck pending or failed work, open **Work accounts** and choose **Recheck or retry accounts**. Completed steps are reused, and duplicate confirmations are serialized. If UiPath times out during dispatch, check the Orchestrator job history before retrying after the dispatch window. Employee audit history includes the confirmation, job submissions and per-provider outcomes.

## Connect a tenant

1. Deploy the application over HTTPS and apply all migrations with `npm run db:migrate`. Configure its canonical `APP_URL` and application database.
2. Import the [EmployeeOnboarding solution](../automation/EmployeeOnboarding/EmployeeOnboarding.uipx) to your UiPath tenant and deploy **ProvisionJoiner** into the target Orchestrator folder. Configure a confidential external application with the `OR.Jobs` application scope and the minimum folder access needed to start the process. Set the organization and tenant names, folder key, process release key, and application credentials from the tenant. Use a random callback secret of at least 32 characters.
3. Set `UIPATH_ONBOARDING_ORG_ID` to the authorized OnboardFlow organization UUID and set `ONBOARDING_ACCESS_POLICIES` using your approved bundles. Designations must match OnboardFlow’s active employee policies. Define both experience levels where appropriate. The values below are illustrative IDs.

   ```json
   {
     "*": {
       "entry_level": {
         "microsoft_skus": ["YOUR-MICROSOFT-SKU-GUID"],
         "outlook_plan": "YOUR-OUTLOOK-PLAN-GUID",
         "teams_plan": "YOUR-TEAMS-PLAN-GUID",
         "usage_location": "IN"
       },
       "experienced": {
         "microsoft_skus": ["YOUR-MICROSOFT-SKU-GUID"],
         "outlook_plan": "YOUR-OUTLOOK-PLAN-GUID",
         "teams_plan": "YOUR-TEAMS-PLAN-GUID",
         "usage_location": "IN"
       }
     }
   }
   ```

   The `"*"` entry is the default for any designation. You can add an exact designation key, such as `"Product Engineer"`, to override the default for that role. Exact designation policies take precedence. Replace the Microsoft GUID placeholders with IDs for subscriptions in your tenant.

   Omit `jira_group` or `github_team` where access is optional for the designation. Configure team and group permissions in the provider before using the bundle.

4. Add the provider credentials and IDs in the server’s secret store. See [the environment example](../.env.example). Microsoft Graph uses an Entra application with admin-consented user and license permissions, available SKU seats, and a tenant-verified corporate domain. IT must use its approved account activation and password reset process. The generated bootstrap password is discarded by OnboardFlow. Atlassian requires a SCIM-enabled directory and a group mapped to Jira product access. GitHub requires a token authorized to manage membership in the configured organization’s team, and a verified username supplied by HR. Enterprise Managed Users and identity-provider-managed team sync use their own provisioning paths.
5. Use a designated test employee and sandbox provider groups for your first live run. Confirm the job in Orchestrator and compare the work-account statuses with each provider’s records.

### Vercel Production settings

The UiPath Orchestrator settings are `UIPATH_ORGANIZATION`, `UIPATH_TENANT`, `UIPATH_FOLDER_KEY`, `UIPATH_RELEASE_KEY`, `UIPATH_CLIENT_ID`, `UIPATH_CLIENT_SECRET`, and `UIPATH_CALLBACK_SECRET`. `UIPATH_ONBOARDING_ORG_ID` is different: it is the UUID of the authorized OnboardFlow organization in PostgreSQL, not a UiPath organization or tenant ID. Keep it limited to the organization approved for live provisioning.

Account creation also requires the separate Microsoft Entra, Atlassian, and GitHub provider credentials and `ONBOARDING_ACCESS_POLICIES` from the environment example. Add these to the same Vercel project and Production target. Vercel applies environment changes to new deployments, so deploy again after changing them.

## Development sessions

Use Entire for development checkpoints. The code repository is public. Use synthetic employee records in coding sessions and keep runtime HR audit data in OnboardFlow and UiPath.

From the solution’s `ProvisionJoiner` directory, run these checks with UiPath CLI and the Maestro Builder SDK installed.

```sh
uip maestro flow check .flow-sdk/ProvisionJoiner.flow.ts --source
uip maestro flow compile .flow-sdk/ProvisionJoiner.flow.ts -o ProvisionJoiner.flow
uip maestro flow validate ProvisionJoiner.flow --output json
```
