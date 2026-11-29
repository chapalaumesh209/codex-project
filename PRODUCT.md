# OnboardFlow
<!-- impeccable:product-schema 1 -->
## Platform
web
## Stack
Next.js App Router, React, TypeScript, PostgreSQL (Supabase compatible), official MCP SDK. The uploaded specification delegates engineering choices within its recommended stack.
## Users and job
HR, procurement, IT and finance administrators execute employee/vendor onboarding. Employees and vendors independently submit information through scoped portals. Reviewers inspect real persisted results.
## Mechanism
External Claude/Codex reasoning calls deterministic, policy-enforced business services through authenticated remote MCP. Web forms use the same services. No internal inference or AI API keys.
## Success
Shiva's onboarding creates records, PDFs, asset reservation, internal access, payroll setup, orientation and notification; editing joining date reconciles them. Vendor activation obeys required documents, verification, approval and acceptance.
## Constraints and evidence
Full requirements in docs/SPECIFICATION.txt. Synthetic BrightWave Technologies data only. Missing personal data stays missing. Internal account creation is separate from external mailbox provisioning. No public deployment or Claude connection claims without evidence. No supplied screenshot/PDF beyond the text attachment was accessible.
## Assumptions
Use the specification's enterprise visual tokens and conventional administration layout. No external provider is configured initially. Public deployment depends on authorized hosting and persistent PostgreSQL credentials.
