# Acceptance results

Evidence date: **November 28, 2026 (Asia/Kolkata)**. All records and documents used for tests were synthetic. This MVP is verified locally and on a public Vercel deployment backed by Supabase PostgreSQL. **Actual Claude account authentication and Claude-initiated natural-language acceptance remain unverified.**

## Executed results

| Check | Result | Evidence and limits |
|---|---|---|
| Full uploaded specification | Read | All 2,679 lines retrieved from the referenced chat attachment; archived as `SPECIFICATION.txt`. Original `/mnt/data` path did not exist on this machine. |
| Workspace inspection | Passed | Workspace was empty. No existing application or repository was reused. |
| TypeScript | Passed | `npm run typecheck`; production build also type-checks. |
| PostgreSQL migrations and synthetic seed | Passed | Four migrations applied to local PostgreSQL 19.0 and hosted Supabase PostgreSQL 17. Local BrightWave seed includes eleven assets and two assigned synthetic colleagues. Each new public workspace receives starter policies/templates and eleven synthetic assets (ten available, one in maintenance), with no pre-existing profiles. |
| Backend / HTTP / OAuth / MCP suite | **43/43 passed** | `npm test`, with isolated organizations and real database writes; no business-service mocks. |
| Browser onboarding acceptance | **6/6 passed** | Headless installed Chrome via Playwright; employee creation, date reconciliation and refresh, independent portal session, all management modules, vendor creation and an authorized review. Final browser suite provisions its own isolated organization. |
| Browser sign-in regression | **5/5 passed** | Wrong-then-correct password, stale login redirects, retained application destinations, rejected external redirects and loopback-IP sign-in. The actual demo account also reached the dashboard and remained authenticated after refresh on both local hostnames. |
| Production build | Passed | Optimized Next.js 16.4.6 build, server routes and standalone packaging with static assets. |
| Local production HTTPS HTTP/OAuth/MCP smoke | **9/9 passed** | Same HTTP suite executed against the production build on `https://localhost:3443`, with a locally trusted test certificate. This is not public HTTPS deployment. |
| Fresh-browser production capture | Passed | Login to the local production HTTPS build; existing PostgreSQL records appeared in a separate application process. Zero browser page errors. |
| Local database restart | Passed after launcher correction | A subsequent start exposed unconditional initialization of the existing cluster. The launcher now detects `PG_VERSION`, reuses the saved cluster, and creates the application database only when absent. Restart and authenticated profile reads verified that Shiva and vendor records were preserved. |
| Responsive geometry | Passed | 1440px desktop and 390px mobile captures; no mobile root overflow; first profile’s status is inside the initial 844px viewport. |
| Visual review | Scored fixes resolved | Independent dashboard review confirmed mobile priority columns, clean wrapping headers and removal of the development overlay. Its final ship verdict covers those listed fixes; other modules have browser functional coverage, not a full visual audit. |
| Dependency installation audit | Passed | npm reported zero vulnerabilities at installation. This is a point-in-time dependency check, not a penetration test. |
| Git/secret exclusion | Checked | `.env`, local database, credential handoff, build output and dependencies are ignored and excluded from the source archive. No AI inference credentials are requested or used. |

The nine production smoke scenarios overlap the original backend suite; they are a second runtime verification, not nine additional distinct business scenarios.

## What the 43-test suite establishes

- Shiva creates actual persistent employee, workflow, department/manager references, PDF documents, laptop reservation, internal identity, three internal access grants, payroll setup, calendar event, invitation and notification.
- Missing contact data/documents remain missing; setup readiness does not claim completed formalities.
- PDF downloads contain real PDF bytes with matching stored SHA-256 digests and require authorization.
- Same idempotency key/input replays without extra outputs; changed input conflicts. Employee/vendor duplicate identifiers are rejected.
- Concurrent employees never reserve the same device. Exhaustion blocks allocation while payroll, calendar and document operations continue.
- Scope/expiry/rotation protects portals; invalid tokens, cross-profile document requests and attempted role escalation fail.
- The December 15 → December 20 edit persists, reschedules orientation, updates payroll date and instructions, creates new unsigned versions and preserves previously accepted PDF bytes.
- Designation changes revoke old internal application grants, apply the new role policy and reevaluate assets. Compensation changes require a fresh approval reference.
- Vendor fields and sources persist, bank/tax data are encrypted and masked, payment terms follow policy, and activation requires actual review records plus latest agreement acceptance.
- Category changes reset activation eligibility and agreement acceptance. Missing information and required independent verification do not produce false activation.
- Uploaded bytes remain private; extraction populates permitted missing fields, preserves source references, flags conflicts and does not execute instructions embedded in documents.
- Forced RLS isolates organization reads/writes. IT responses omit compensation throughout profile, operation outputs and audit changes; procurement cannot open employee details.
- Persisted running workflow state resumes without duplicate outputs. A real missing-template failure is recorded; independent operations continue and failure attempts stop at three.
- A fully documented employee reaches 100% only after portal acceptance, physical-handover records and permitted attendance records.
- Inventory recovery creates a missing asset acknowledgement after a laptop becomes available. Releasing and reallocating an asset preserves assignment history, reopens calculated progress and creates a new acknowledgement version.
- A real official SDK client discovers all fifteen tools and creates an employee over HTTP. Unauthorized reviewer mutation is rejected.
- OAuth discovery, DCR, PKCE S256, code one-time use, resource audience, rotating refresh tokens, active membership and revocation work locally.
- Login uses HttpOnly sessions; cross-origin cookie writes fail; logout revokes the session.

## Public deployment and remaining gates

| Gate | Status | Exact blocker / next step |
|---|---|---|
| Public application URL | **Verified** | [https://onboardflow-platform.vercel.app](https://onboardflow-platform.vercel.app); anonymous login/registration pages return 200. Vercel production build ready. |
| Public remote MCP endpoint | **Verified** | `https://onboardflow-platform.vercel.app/mcp`; 401 challenge without credentials; DCR, PKCE, consent, all 15 tools and employee/vendor execution tested over public HTTPS. |
| Real Claude account authentication and tool use | **Not executed** | Requires public deployment and an authorized actual Claude account. Official SDK testing is not a substitute. Add the custom connector using automatic OAuth registration and record the real results. |
| Claude-initiated flagship natural-language demo | **Not executed** | Tool behavior is exercised through the official SDK; actual Claude reasoning/client behavior remains unverified. |
| Public fresh-session / close-Claude acceptance | **Partially verified** | Public API portal session is independent of the organization cookie. The actual Claude-initiated then close-Claude sequence remains unexecuted. Fresh public browser results are recorded below. |
| Live Supabase PostgreSQL/Auth/Storage | **PostgreSQL verified** | Hosted PostgreSQL 17, strict TLS, restricted `NOSUPERUSER NOBYPASSRLS` runtime role and RLS isolation verified. Authentication is application-owned; Supabase Auth/Storage are not used. |
| Docker image / cloud deployment build | **Vercel verified; Docker unexecuted** | Vercel built and serves the actual application. Docker daemon was unavailable locally. |

## Deliberately unsupported or limited

External mailbox provisioning, independent government/bank verification, transactional email delivery, external calendar, electronic signature services, financial transactions and payroll disbursement are unconfigured/unsupported. Current operations create real **internal** records. No external delivery, signature, physical possession or authenticity is fabricated.

The original assignment PDF and UI screenshot were not present in the accessible attachment; only its enterprise visual text requirements were followed. No exact screenshot-fidelity claim is made.

Crash-recovery tests resume persisted interrupted state and verify duplicate prevention. A forced operating-system kill in the middle of a database transaction, managed-database failover, backup restore, production load/security audit and multi-region concurrency were not exercised. PostgreSQL rollback/locking behavior underpins the implementation but those broader operational checks remain separate.

## Development checklist

- [x] Read full available specification and inspect workspace.
- [x] Verify current official Claude and MCP SDK documentation.
- [x] Implement organization auth, RBAC, persistent PostgreSQL and forced RLS.
- [x] Implement employee/vendor execution using shared deterministic services.
- [x] Implement asset locking, real documents, internal identities/access, payroll, calendar and notifications.
- [x] Implement editable profiles, impact preview, versioned reconciliation and scoped portals.
- [x] Implement official SDK remote HTTP MCP and OAuth endpoints; verify through official client.
- [x] Run local backend, browser, production-build and local production HTTPS checks.
- [x] Supply environment template, migrations, synthetic seed, README, demo and deployment instructions.
- [x] Deploy to an authorized public host backed by persistent cloud PostgreSQL.
- [ ] Connect an actual Claude account and execute the full live acceptance procedure.
- [x] Validate public authentication, independent portal access and persisted operations; record actual evidence below.

Do not mark the remaining boxes complete until the corresponding actions are actually performed.

## Sign-in correction

A successful login could previously navigate back to `/login` because an earlier unauthorized sign-in had stored that page as the return destination. Failed sign-ins now display their error without redirecting; successful sign-ins accept only approved same-origin application/connection destinations. Development accepts equivalent loopback addresses on the same protocol/port; production retains exact-origin checks. Login limits now isolate accounts while retaining account and IP limits. After these changes, all 37 backend/security tests, five sign-in browser regressions and the production build passed. Earlier onboarding browser and local production HTTPS results above were recorded before this correction.

## Codex local connection recovery

On November 28, 2026, the saved `onboardflow` registration was enabled and OAuth credentials existed, but neither local port 3000 nor 55432 had a listener after Codex restarted. Both services now run through a macOS background job independent of the Codex execution session. The installed Codex app-server MCP client successfully authenticated and returned all 15 tools, `toolsError: null`, and server identity OnboardFlow 1.0.0. The current chat's tool inventory still did not include OnboardFlow. Tool discovery is verified; the three requested read operations have not been executed through this chat. No Claude or public deployment claim follows from this local check.

The new `local:stop` / `local:start` commands were exercised successfully, followed by another authenticated native Codex discovery of all 15 tools. `local:status`, repeated `local:start` (idempotent), and TypeScript checking passed. The app and database were left running. These services survive a Codex restart; they are not installed to auto-start after macOS logout/reboot.

## Public deployment evidence

Source: [chapalaumesh209/onboardflow](https://github.com/chapalaumesh209/onboardflow). The first public Vercel deployment reached READY, anonymous pages returned 200, and `scripts/verify-deployment.ts` passed ten checks against the stable HTTPS alias. These checks use only the public HTTP/OAuth/MCP interfaces and the official SDK, not database reads or business-service imports. They create and update clearly synthetic reviewer records. The final report is in `public-acceptance.json`.

Checks cover authentication/discovery; DCR, consent and PKCE; all 15 tools; Shiva policy execution, laptop reservation and idempotency; date reconciliation and private PDF download; independent employee portal/private upload; vendor reviews/acceptance/activation and masking; public signup with an isolated workspace; and OAuth revocation. Synthetic review records explicitly disclose that this was an automated test, not independent bank/government verification.

Local regression results: 42 backend tests and 12 browser tests pass. A shared browser-worker database teardown was corrected, and the registration test now uses the real sign-out button to avoid competing manual navigation. Fresh-checkout CI found an empty `public` directory packaging issue; the packaging script now creates that directory. Subsequent GitHub CI runs passed all checks. Earlier failed runs are retained in GitHub's history.

No live Claude account was authenticated. The public SDK checks do not establish actual Claude natural-language behavior. Git-to-Vercel auto-deployment is unconfigured because the Vercel GitHub connection lacks write/admin access to this repository; authorized CLI deployment was used. No production secrets, browser traces, portal credentials or database files are committed.

Fresh public browser verification passed: owner sign-in in a new Chrome context, persisted Shiva profile, employee portal in a separate context with no organization session, 390px mobile dashboard without horizontal overflow, and zero browser page errors. See `public-browser-acceptance.json`.

## Canonical URL update

The public application now uses `https://onboardflow-platform.vercel.app`, a verified project production domain. A production build from the unchanged tested application commit was staged and promoted with the new origin. All ten public acceptance checks were rerun on this address. A fresh browser verified legacy sign-in and scoped portal redirects, the professional URL in newly issued invitations and MCP settings, existing records, mobile layout and zero page errors. The new deployment's runtime error scan returned zero records. See `domain-change-verification.json`. Existing OAuth clients must update the endpoint and authorize again because the MCP resource audience changed.

## Personal portals and demo prompt update

Local verification passed: **43 backend/HTTP/OAuth/MCP tests, 13 browser tests, TypeScript checking and a production build**. New browser coverage verifies employee/vendor personal invitation paths, refresh, legacy fragment links and legacy session storage, separate cached invitations, employee sign-out without clearing the vendor session, and rejection of a mismatched invitation on an already-open personal URL. The HTTP suite also checks token/path binding. Signup accepts exactly eight characters and rejects seven; new member/seed passwords use the same minimum with no additional complexity rules. Existing passwords are not reset.

The Integrations page keeps its previous connector instructions and layout. Separate employee and vendor prompts explicitly use Volopay and check the connected workspace first. Desktop (1440px), intermediate (900px) and mobile (390px) checks found no root overflow or browser page errors. Portal company names come from the scoped organization rather than hardcoded BrightWave text. Newly issued invitations use employee/vendor ID and name paths; older invitations remain supported. Public verification passed and is recorded in `portal-and-integration-verification.json`.

## Claude Code first and removal of alert banners

Following the subsequent UI request, Integrations now starts with copyable Claude Code HTTP/OAuth commands, followed by **or** and the existing connector setup steps. The Codex CLI example was removed from this page. Commands were checked against the official Claude Code MCP documentation on November 28, 2026; this does not establish an actual Claude account connection. Both Volopay prompts remain.

Informational notice banners were removed across the application. Errors and success feedback use plain inline text; errors remain accessible through polite status announcements. Asset release and physical handover use inline confirmation checkboxes instead of browser confirmation pop-ups. Authorization and backend policy checks are unchanged. All **13 browser tests**, TypeScript checking and the production build passed again after these UI changes. The earlier **43 backend tests** and **10 public HTTP/OAuth/MCP checks**, including public eight-character signup, passed on the same backend implementation. The GitHub checks for personal-portal runtime commit `8f30382` passed.

The final UI runtime commit `f721a37` was built on Vercel, staged and promoted as deployment `dpl_9ARrnuiYQJR7v9vKYVSf8ZT2AAnY` at the professional public domain. **Nine public browser checks passed with zero page errors**: top-position Claude Code commands and exact clipboard contents; the “or” connector alternative; both Volopay prompts; desktop/intermediate/mobile geometry; personal path authorization; scoped company names and refresh; separate employee/vendor sessions with mismatch rejection; per-person sign-out; legacy links; and the published password boundary. Several related assertions share a check. Eight-character public signup also passed in the ten-check SDK run on the preceding deployment of the same backend. No actual Claude connection was claimed.

GitHub CI also passed for final runtime commit `f721a37`: [Application checks run 46148719923](https://github.com/chapalaumesh209/onboardflow/actions/runs/46148719923), covering PostgreSQL 17 migrations, type checking, production build, all 43 backend tests and all 13 browser tests.

## Demo prompt placement

The next UI refinement moves both existing Volopay prompts immediately below Claude Code setup, before **or** and the connector alternative. Public browser verification confirms this exact order, two prompt blocks, both copy buttons matching the displayed text, the Settings link, no root overflow at 1440/900/390px and zero page errors. TypeScript and the production build pass. Runtime commit `1f38e4e` is deployed as `dpl_7hWppzwYLBj2rd2D9UCFGK3HCeD7`; evidence is in `prompt-order-verification.json`. Prompt content and onboarding behavior are unchanged.

## Dashboard and integration section removal

Removed the recent authenticated MCP activity panel, dashboard execution overview, recent-onboarding subtitle and View workflows shortcut. TypeScript and the production build passed. Public browser checks confirm the requested removals, retained onboarding table and both working demo prompt copy buttons, no overflow at desktop/intermediate/mobile widths and zero page errors. See `sections-removal-verification.json`. Backend execution and audit records are unchanged.
