# Deploy OnboardFlow

Production is deployed at [https://onboardflow-platform.vercel.app](https://onboardflow-platform.vercel.app) with source at [https://github.com/chapalaumesh209/onboardflow](https://github.com/chapalaumesh209/onboardflow). Vercel project: `onboardflow` in `umeshs-projects-b75118c9`; Supabase project: `hphdaxhntgkvirilwrre` (Mumbai, PostgreSQL 17). Four migrations and a restricted server runtime role are installed. Production secrets are stored in Vercel, not GitHub. See `ACCEPTANCE.md` for executed checks and remaining Claude gates.

The connected Vercel app could not create/read the new project; the authorized Vercel CLI successfully created and deployed it in the same team. Git auto-deployment is **not connected**: Vercel's GitHub identity lacks write/admin access to `chapalaumesh209/onboardflow`. This does not affect the live deployment. To enable automatic deployment, connect/install Vercel for that GitHub account and repository. Until then, deploy from a trusted checkout using `npx vercel@68.0.0 deploy --prod --scope umeshs-projects-b75118c9 --project onboardflow` after signing in. The production variables are already configured.

## Database

1. Create a PostgreSQL database (Supabase PostgreSQL is compatible).
2. Use its direct connection or session pooler for migrations. The migration account must create the `onboardflow_tenant` NOLOGIN role and grant role membership. Use an administrator if the selected managed account restricts role creation.
3. Configure `DATABASE_URL`, TLS, `APP_URL`, a stable random `DATA_ENCRYPTION_KEY` and a strong initial synthetic owner password through the host’s secret manager.
4. Run `npm ci`, `npm run db:migrate` and `npm run db:seed` from a trusted machine. Set `SEED_OWNER_PASSWORD` explicitly in deployment so no local credential file is needed as the access source.
5. Provision a non-superuser application login using `runtime-role.sql` (adjust the database name). Switch production `DATABASE_URL` to this login. Keep migration credentials separate.
6. Enable managed database backups. Back up the encryption key separately. Do not expose PostgreSQL publicly without provider network/TLS controls.

The schema uses PostgreSQL features available in 15+; the local execution evidence used PostgreSQL 19.0 from the bundled development package. Supabase-hosted migrations and RLS were verified on the live project, including separate public workspaces and cross-organization access denial. Auth tables receive no anonymous/authenticated direct API grants. The app uses server-side SQL; it does not rely on public PostgREST access.

## Vercel

Import the repository as a Next.js project. Configure the server-only variables from `.env.example`. Set the actual stable public HTTPS origin as `APP_URL`, rebuild and deploy. Node runtime is explicitly declared for routes; MCP requests use the same service layer. The per-route duration is capped at 60 seconds, and no detached worker is assumed. `vercel.json` supplies the Next.js build command and Mumbai region. Vercel builds use platform packaging; Docker/local production builds retain standalone output. Uploads are capped at 3 MiB so multipart requests and base64 MCP responses stay within Vercel’s default 4.5 MB function payload limit. The paid/beta 20 MiB opt-in is not required.

Vercel production builds and anonymous access to the stable production alias were verified. The app’s `pg` connections require Node/server TCP support, not an edge-only environment. Use the provider’s appropriate PostgreSQL pooler and review connection limits for expected concurrency. Vercel pools attach through `@vercel/functions` with a five-second idle timeout. For Supabase, set `DATABASE_SSL=true` and `DATABASE_SSL_CA` to the provider root certificate PEM; certificate and hostname verification remain enabled. Remove SSL query parameters that would override these explicit TLS settings. Migrate using an administrator; the server-only `onboardflow_app` account must have both `onboardflow_tenant` and `onboardflow_registration` role membership.

## Docker / Node hosting

The Dockerfile builds standalone Next.js and runs as a non-root user. Supply secrets at runtime, terminate HTTPS at the authorized host, and keep PostgreSQL persistent and separate. Perform migrations/seed from a trusted operator checkout before starting the container. Do not run `db:start` inside a production web container.

```sh
docker build -t onboardflow .
# Configure the production secret environment through your hosting platform.
docker run --env-file /secure/path/onboardflow.env -p 3000:3000 onboardflow
```

Container construction is provided but was not executed: the local Docker daemon was unavailable. `npm run build` is the directly exercised production build path.

## Verify after publication

- Open a fresh browser, sign in with a synthetic reviewer account, and inspect real organization records.
- Request MCP without a token: expect 401 plus the protected-resource metadata challenge.
- Confirm both OAuth discovery documents use the exact public origin.
- Add the endpoint to an actual Claude account, authenticate, enable the connector and call `get_organization_context`.
- Execute the Shiva prompt with a unique idempotency key, then inspect PostgreSQL and the live UI for each output.
- Edit December 15 to December 20 and verify new PDFs, calendar, payroll date, notification and audit history.
- Open the secure invitation in a separate browser context; close Claude and verify the portal still works.
- Exercise the vendor workflow with synthetic documents, required reviews and acceptance.
- Revoke OAuth/token access and verify the next request is denied.
- Record the actual deployment URL, commit, date, client version and outcomes in `ACCEPTANCE.md`. Do not change its unverified gates without performing these tests.

## Troubleshooting

**Database permissions:** migrations need role creation; business transactions need membership in `onboardflow_tenant`; auth queries need runtime grants. Do not solve RLS errors by disabling RLS.

**TLS:** use the managed provider’s valid connection endpoint/certificate configuration. Do not disable certificate verification to force a connection.

**OAuth callback:** use `https://claude.ai/api/mcp/auth_callback` for hosted Claude, PKCE S256, the exact registered redirect and `/mcp` resource audience. Choose automatic registration; client metadata document identities are not implemented.

**Private hosting gate:** the MCP and OAuth endpoints must be reachable by Claude’s servers. A separate website login wall in front of them can prevent discovery. Application authentication remains required.

**No eligible assets:** add correct category/location inventory, then resume. Other independent operations should already be recorded.

**Missing required documents:** upload through the portal and process their extracted fields through an authorized human or external client. Uploading does not invoke Claude automatically.

**Duplicate:** inspect the existing profile; use the same idempotency key to replay the same request. Do not bypass duplicate controls with fabricated identifiers.

**Revision conflict:** reload the latest profile before editing. Do not reuse stale revisions.

**Expired portal:** create a new secure invitation from the organization profile; the previous link is revoked. Links contain credentials in a URL fragment and must be shared privately.

## Public workspace access

`PUBLIC_SIGNUP_ENABLED=true` enables `/signup` and `POST /api/auth/register`. Registration atomically creates the organization, password-hashed owner, private session, ten starter policies, six departments/managers, templates, internal applications and ten available synthetic laptops. No existing employee or vendor is copied into another workspace. RLS applies to the starter records and every subsequent operation. Signup limits are persisted in PostgreSQL (five attempts per address/hour and 100 globally/hour). No email-verification or password-reset email delivery is implemented; the registration page discloses this limitation.

Share the stable production URL and `/mcp` endpoint. Each visitor creates a workspace, adds the endpoint in a compatible Claude/Codex client, signs in and approves OAuth. They never need the operator’s bearer token. The production MCP/discovery/OAuth routes must be accessible without a Vercel team login; application sessions, scoped OAuth and policy enforcement remain active. Keep preview environments protected and do not point arbitrary preview deployments at production secrets.

Production aliases redirect to the configured `APP_URL` before login, keeping OAuth audiences and cookie origins consistent. Preview deployments retain Vercel authentication and have no production secret variables configured.

Supabase quoted the new project at $0/month when it was created. Vercel reports the selected team as Hobby. Those are observed plan states, not a guarantee of future pricing or unlimited usage; neither service was upgraded to a paid plan in this task.

## Professional public domain

The canonical application origin is `https://onboardflow-platform.vercel.app`. It is a verified production domain attached to the project, so it follows future production releases. Application, sign-up, profile, portal and MCP links are derived from this origin. The previous account-named and generated production aliases redirect to this address. Vercel's internal dashboard/build URLs can still contain the team slug; they are not the public application links.

Existing users sign in at the new origin with their same account. MCP clients configured for the old public endpoint must update to the new `/mcp` URL and authorize OAuth again because the resource audience changed. Existing organization records and permissions remain in the same database.
