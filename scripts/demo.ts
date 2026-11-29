import "dotenv/config";
import { pool, type Actor } from "../src/lib/db";
import { onboard } from "../src/lib/workflows";
import { SHIVA, DEMO_VENDOR } from "../src/lib/schemas";
const org = "11111111-1111-4111-8111-111111111111";
const member = (
  await pool.query(
    "SELECT user_id FROM organization_members WHERE organization_id=$1 AND role='owner' AND active=true LIMIT 1",
    [org],
  )
).rows[0];
if (!member) throw new Error("Run db:seed first.");
const a: Actor = {
  orgId: org,
  userId: member.user_id,
  role: "owner",
  source: "seed",
};
for (const [type, input, name] of [
  ["employee", SHIVA, "Shiva"],
  ["vendor", DEMO_VENDOR, DEMO_VENDOR.legal_name],
] as const) {
  // Only skip a seeded example by its exact synthetic entity name; do not merge
  // unrelated records or silently change duplicate identifiers.
  const exists = await pool.query(
    "SELECT id FROM entities WHERE organization_id=$1 AND type=$2 AND name=$3",
    [org, type, name],
  );
  if (exists.rowCount) {
    console.log(`${type} demo already exists; no record changed.`);
    continue;
  }
  const result = await onboard(a, type, {
    ...input,
    idempotency_key: `brightwave-flagship-${type}-v1`,
  });
  console.log(
    `${result.entity.code}: setup=${result.workflow.setup_status}, overall=${result.workflow.status}`,
  );
  // Do not print or persist invitation credentials in a demo log. Reissue from UI.
}
await pool.end();
