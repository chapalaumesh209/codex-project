# New joiner onboarding

An authenticated HR webhook for OnboardFlow. An `employee.joined` event checks the active employee designation policy and starts the internal onboarding workflow. OnboardFlow applies the policy for each designation, including its application access and eligible onboarding steps.

## Run the service

Use Node.js 20 or later. Run `npm ci` and `npm test`. Set these values through your runtime’s secret store, then run `npm start`.

| Variable | Purpose |
| --- | --- |
| `HR_WEBHOOK_SECRET` | Shared signing secret of at least 32 characters. |
| `ONBOARDFLOW_TOKEN` | Authorized bearer token for the OnboardFlow MCP server. |
| `ONBOARDFLOW_URL` | HTTPS MCP endpoint. Defaults to the connected workspace endpoint. |
| `PORT` | Listen port. Defaults to 3000. |

Expose `POST /webhooks/hr` over HTTPS. Configure your HR system or an adapter to send the event only after HR confirms the employee has joined. Send `X-HR-Timestamp` as Unix seconds and `X-HR-Signature` as `sha256=<lowercase hex>`, computed with HMAC-SHA256 over the timestamp, a period, and the exact raw request body. Sign retries with a fresh timestamp. Requests outside the five-minute window are rejected.

```json
{
  "type": "employee.joined",
  "employee_id": "synthetic-123",
  "employee": {
    "full_name": "Synthetic Joiner",
    "designation": "Software Engineer",
    "joining_date": "2026-11-29",
    "location": "Remote",
    "annual_ctc_minor": 120000000,
    "compensation_approval_reference": "synthetic-only",
    "personal_email": "joiner@example.invalid",
    "phone": "+12025550100"
  }
}
```

Use the HR system’s stable employment record ID, unique to this employment period. Keep the approved payload identical across delivery retries. Compensation is in INR paise. For real events, supply the actual compensation approval reference. Optional employee fields are `department`, `employment_type`, and `reporting_manager`.

## Verify a run

- **200 recorded** returns the OnboardFlow workflow ID. Use `get_execution_history` with that ID to confirm each required step.
- **422 needs_hr_review** identifies fields to correct before replaying.
- **502 onboardflow_request_failed** indicates a failed provider request. Retry the same event with backoff and a fresh signature. If it persists, investigate access or idempotency conflicts before sending a changed payload.

Use OnboardFlow’s `retry_failed_operations` for recorded workflows with failed steps. It preserves successful steps and limits retries. Resolve blocked steps in the HR or IT system. For changes to a recorded employee, use OnboardFlow’s employee update operation.

The connected workspace covers its internal accounts. Add your identity provider or service integrations for required external mailboxes and other external applications. Verify those accounts in their provider records before marking onboarding complete.

## Entire checkpoints

Enable capture with `entire enable --agent codex --local --skip-push-sessions`. Run `entire status` to verify that checkpoint uploads are disabled. Use synthetic data in Codex sessions. The onboarding audit history lives in OnboardFlow.
