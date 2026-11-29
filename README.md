# OnboardFlow

OnboardFlow manages employee onboarding from an approved HR profile through internal setup, employee self-service, and work-account provisioning. HR confirms the employee’s actual start. UiPath Maestro then runs the policy for their designation and experience, with separate status for Outlook, Teams, Jira, and GitHub.

- **Employee workspace** tracks profiles, formalities, documents, assets, internal access and provisioning history.
- **UiPath Maestro** runs the [ProvisionJoiner Flow](automation/EmployeeOnboarding/ProvisionJoiner/ProvisionJoiner.flow) and records the Orchestrator job in the employee profile.
- **Entire** records development checkpoints. Runtime employee data belongs in OnboardFlow and the authorized provider systems.

Vendor onboarding and the previous MCP endpoints are disabled in this release. Database migrations preserve historical records.

For provisioning setup and deployment, see [Employee accounts with UiPath](docs/uipath-onboarding.md).

## Quick local setup

Requires Node.js 20.9+ (Node 22 recommended) and npm. Run commands from this repository directory.

```sh
npm ci
npm run setup:local
npm run db:start
```

Keep PostgreSQL running in that terminal. In a second terminal:

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

Open [the local application](http://localhost:3000). The synthetic owner email defaults to `owner@brightwave.example`. The seed script generates a random password and saves a development-only handoff at `.local/reviewer-credentials.txt` with owner-only file permissions. This file is ignored by Git and excluded from delivery archives. Authentication stores only a scrypt hash in PostgreSQL. You may instead set `SEED_OWNER_PASSWORD` to a strong secret before first seeding. Re-running seed does not reset passwords or duplicate data.

`db:start` launches genuine PostgreSQL using a bundled development binary; it is not an in-memory database. Data remains in `.local/postgres` after shutdown. The bundled development PostgreSQL package is a prerelease; production should use a managed stable PostgreSQL release. Docker is an alternative:

```sh
# Set POSTGRES_PASSWORD securely in your shell, without committing it.
docker compose up -d postgres
# Update DATABASE_URL in .env to match, then migrate and seed.
```

Do not use both PostgreSQL launch methods on port 55432. On a shared/public machine, remove the local credential handoff after retrieving it and provision individual accounts.

### Keep the local app running when Codex closes (macOS)

After setup, migration and seed, stop any foreground `db:start` / `dev` processes, then run:

```sh
npm run local:start
npm run local:status
```

This starts the app and persistent local PostgreSQL as a macOS background job independent of Codex. It survives closing or restarting Codex, but does not install an automatic login item; run `local:start` again after logging out or rebooting. Logs are in `.local/services.stdout.log` and `.local/services.stderr.log`. Stop both services with `npm run local:stop`. Do not combine this mode with Docker or another process using ports 3000/55432. Other operating systems can keep the two foreground terminals open.

## Checks

Run `npm run db:migrate` against a disposable database, start the app with `npm run dev`, then run `npm test` and `npm run test:browser`. Run `npm run build` to verify the production bundle. UiPath Flow checks are listed in the [provisioning guide](docs/uipath-onboarding.md).
