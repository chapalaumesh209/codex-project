# Deploy OnboardFlow

Production runs at [onboardflow-platform.vercel.app](https://onboardflow-platform.vercel.app). The Vercel project is `onboardflow` in `umeshs-projects-b75118c9`, with the `OnboardFlow` Supabase project in Mumbai. Source lives in [codex-project](https://github.com/chapalaumesh209/codex-project). Production uses a server-side PostgreSQL login and the application's workspace authentication.

## Database and hosting

1. Apply `migrations/` with `npm run db:migrate` from a trusted administrator environment. For Supabase migrations, use the direct connection or session pooler. Keep administrator credentials separate from the runtime login.
2. Configure the runtime role using [runtime-role.sql](runtime-role.sql) on a new database. Use the application's restricted runtime login for Vercel. Business operations use forced row-level security, and the authentication tables are inaccessible to browser API roles.
3. Store `DATABASE_URL`, `DATA_ENCRYPTION_KEY`, and the authorized provider credentials in server-only Vercel environment variables. Keep the existing encryption key when deploying a new build against existing data. Keep TLS certificate verification enabled. Set `DATABASE_SSL=true` and supply the certificate in `DATABASE_SSL_CA` where the database connection requires a private CA.
4. Set `APP_URL` to the canonical HTTPS origin. Deploy as Next.js. The repository uses the Node.js runtime and Vercel's Mumbai region.

For the current project, use its existing link and deploy from the repository root. Git auto-deployment is separate from this CLI deployment.

```sh
npx vercel@68.0.0 deploy --prod --scope umeshs-projects-b75118c9
```

## Verify the public deployment

Use a designated synthetic workspace owner. Set `SMOKE_EMAIL` and `SMOKE_PASSWORD` through your shell's secret mechanism, or set `SMOKE_CREATE_WORKSPACE=true` to create an isolated synthetic workspace when signup is enabled. The check creates one synthetic employee per run and revokes its session on completion. It leaves the synthetic record for inspection.

```sh
DEPLOYMENT_URL=https://onboardflow-platform.vercel.app npm run verify:deployment
```

The script checks the HTTPS session, workspace policy, persisted employee profile, replay safety, account-status endpoint, and retired MCP and vendor routes. It does not request external accounts.

## UiPath and Entire

[ProvisionJoiner](../automation/EmployeeOnboarding/ProvisionJoiner/ProvisionJoiner.flow) runs in UiPath Maestro. Configure the Orchestrator folder and release, the application's approved provisioning workspace, and the provider connections using [Employee accounts with UiPath](uipath-onboarding.md). Review the Orchestrator job and the employee's work-account audit before marking a real joiner's accounts ready.

Use [Entire](https://entire.com/gh/chapalaumesh209/codex-project/sessions) to inspect development sessions. Use synthetic employee details in development transcripts. Runtime employee records and provider credentials remain in their configured systems.
