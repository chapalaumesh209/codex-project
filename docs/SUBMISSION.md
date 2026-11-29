# OnboardFlow submission

- **Live app:** https://onboardflow-platform.vercel.app
- **Create a workspace:** https://onboardflow-platform.vercel.app/signup
- **Source repository:** https://github.com/chapalaumesh209/onboardflow
- **Remote MCP endpoint:** https://onboardflow-platform.vercel.app/mcp
- **CI:** https://github.com/chapalaumesh209/onboardflow/actions/workflows/ci.yml
- **Executed checks and limits:** [ACCEPTANCE.md](ACCEPTANCE.md)

## Reviewer access

Create your own workspace using your name, email and a password of at least 8 characters. Each account receives an isolated organization with starter policies, sample managers, templates, internal applications and sample laptop inventory. Existing employee/vendor records are not copied from someone else's workspace. Email verification and password-reset delivery are not implemented; the registration page states this limitation.

No shared administrator password or AI API key is required. The local `test@example.com` account belongs to the local development database and is not a public reviewer credential.

## Connect your MCP client

In Codex Settings → MCP servers, add a Streamable HTTP server called `onboardflow` using the endpoint above. Leave the bearer-token field empty, authenticate with OAuth, sign in to your own workspace and approve access. Restart the client to load the tools. The application enforces the signed-in account's organization and role on every tool call.

Claude Code command line, shown first on the Integrations page:

```sh
claude mcp add --transport http --scope user onboardflow https://onboardflow-platform.vercel.app/mcp
claude mcp login onboardflow
claude
```

For Claude, add the endpoint as a custom connector, choose OAuth and automatic client registration, sign in, approve, and enable the connector in the chat. This server permits the official Claude callback and loopback callbacks used by compatible local clients. Other hosted clients may require additional exact redirect-URI support. A real Claude account connection has not been verified in this submission.

Start with this read-only prompt:

> Using only OnboardFlow MCP tools, retrieve my organization context, list onboardings, and retrieve Shiva's status if he exists. Do not modify data or use terminal, browser or database alternatives.

## Flagship and vendor demo

1. For the MCP demo, name your workspace **Volopay** (or update the company name in **Settings**). Integrations displays separate employee and vendor test prompts with copy buttons. In a fresh workspace, open **Onboard employee → Load Shiva demo**. Review the synthetic compensation approval and submit. Alternatively, use the flagship prompt copied from **Integrations** through your connected client. Do not run both creation paths for the same employee; duplicate controls are intentional.
2. Inspect the employee profile: eligible reserved laptop, six generated PDFs, internal identity and application access, payroll setup, orientation, notifications, execution history and remaining formalities. Missing personal information stays missing. Internal setup completion is distinct from completed employment formalities.
3. Edit the joining date, preview the impact, save and refresh. Inspect versioned PDFs, payroll date, calendar and audit history.
4. Issue a portal invitation and open it privately in a separate browser context. Supply required information, upload a synthetic document, review and acknowledge agreements. The scoped portal works independently of the organization session and external AI client.
5. Open **Onboard vendor → Load synthetic vendor demo**, review and submit. Examine the agreement, masked banking fields and required reviews. Authorized review records and vendor portal acceptance govern activation. No real bank/government verification or payment occurs.

## What was verified

The application is hosted on Vercel, backed by Supabase PostgreSQL 17 through strict TLS and a restricted runtime role. 43 local backend/security/HTTP/MCP tests and 13 browser tests passed, followed by successful GitHub CI. Ten public HTTPS checks exercised real DCR/PKCE/OAuth, all fifteen tools, employee/vendor execution, asset reservation, persistence, reconciliation, private documents, scoped portals, isolated signup and token revocation. A fresh public browser also verified sign-in, Shiva's persisted profile, an independent portal, mobile layout and zero page errors.

These are actual application/SDK checks. Actual Claude authentication and a Claude-initiated natural-language demonstration remain unverified. Mailbox provisioning, external email/calendar delivery, government/bank checks, e-signature services and payroll payments are unconfigured/unsupported; the UI reports internal records accurately.

Git-to-Vercel automatic deployment needs additional GitHub repository access for the Vercel account. The published app was deployed successfully using the authorized CLI. See [DEPLOYMENT.md](DEPLOYMENT.md) for maintenance and [DEMO.md](DEMO.md) for a video outline.
