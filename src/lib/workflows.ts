import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  tenant,
  one,
  AppError,
  requireRole,
  audit,
  type Actor,
  type DB,
  serial,
} from "./db";
import {
  employeeSchema,
  vendorSchema,
  employeePatch,
  vendorPatch,
  evidenceSchema,
  policyConfig,
} from "./schemas";
import { hash, encrypt, decrypt, token, origin, safeJson } from "./security";
import { generateDocuments } from "./documents";
import { portalPath } from "./portal-links";

export type Entity = Record<string, any>;
type OperationResult = {
  status: "completed" | "blocked" | "not_applicable";
  message: string;
  data?: Record<string, unknown>;
};
type Context = {
  db: DB;
  a: Actor;
  e: Entity;
  w: Entity;
  p: Entity;
  portalUrl?: string;
};
const complete = (
  message: string,
  data: Record<string, unknown> = {},
): OperationResult => ({ status: "completed", message, data });
const blocked = (
  message: string,
  data: Record<string, unknown> = {},
): OperationResult => ({ status: "blocked", message, data });
const employeeOps: [string, string[]][] = [
  ["create_record", []],
  ["assign_department", ["create_record"]],
  ["validate_documents", ["create_record"]],
  ["reserve_asset", ["assign_department"]],
  ["create_account", ["assign_department"]],
  ["grant_access", ["create_account"]],
  ["payroll_setup", ["create_record"]],
  ["schedule_orientation", ["assign_department"]],
  ["generate_documents", ["assign_department"]],
  ["create_portal", ["create_record"]],
  ["welcome_notification", ["create_portal"]],
  [
    "employment_formalities",
    [
      "validate_documents",
      "generate_documents",
      "reserve_asset",
      "schedule_orientation",
    ],
  ],
];
const vendorOps: [string, string[]][] = [
  ["create_record", []],
  ["validate_documents", ["create_record"]],
  ["apply_payment_terms", ["create_record"]],
  ["generate_documents", ["apply_payment_terms"]],
  ["create_portal", ["create_record"]],
  ["welcome_notification", ["create_portal"]],
  ["activate_vendor", ["validate_documents", "generate_documents"]],
];
const formalities = new Set([
  "validate_documents",
  "employment_formalities",
  "activate_vendor",
]);
const managementRoles = (type: string) =>
  type === "employee" ? ["hr"] : ["procurement", "finance"];
const sensitiveKeys = new Set([
  "bank_account_reference",
  "bank_account_holder",
  "ifsc",
  "pan",
  "gstin",
]);
const norm = (v: string) =>
  v
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
function stable(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.keys(v as object)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + stable((v as Entity)[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(v);
}
export function maskProfile(profile: Entity) {
  const p = { ...profile };
  for (const k of sensitiveKeys)
    if (p[k])
      p[k] =
        k === "bank_account_reference"
          ? `•••• ${String(p[k]).slice(-4)}`
          : "••••";
  return p;
}
function hydrate(e: Entity): Entity {
  return {
    ...e,
    profile: {
      ...e.profile,
      ...(e.protected_data ? decrypt(e.protected_data) : {}),
    },
  };
}
function publicEntity(e: Entity, a: Actor) {
  const { protected_data, ...out } = e;
  void protected_data;
  const profile = { ...out.profile };
  if (
    !["owner", "hr", "finance", "reviewer"].includes(a.role) &&
    a.role !== "portal"
  ) {
    delete profile.annual_ctc_minor;
    delete profile.compensation_approval_reference;
  }
  return { ...out, profile: maskProfile(profile) };
}
function redactFinancial(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactFinancial);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k]) =>
            ![
              "annual_ctc_minor",
              "annual_contract_minor",
              "compensation_approval_reference",
              "annual_ctc",
            ].includes(k),
        )
        .map(([k, v]) => [k, redactFinancial(v)]),
    );
  return value;
}
async function identifiers(db: DB, a: Actor, e: Entity, p: Entity) {
  const items: [string, string][] = [["name", `${e.type}:${norm(e.name)}`]];
  for (const key of e.type === "employee"
    ? ["personal_email"]
    : ["gstin", "pan", "registration_reference", "bank_account_reference"])
    if (p[key]) items.push([key, norm(p[key])]);
  await db.query("DELETE FROM entity_identifiers WHERE entity_id=$1", [e.id]);
  for (const [kind, value] of items) {
    const dupe = await one(
      db,
      "SELECT entity_id FROM entity_identifiers WHERE organization_id=$1 AND kind=$2 AND value_hash=$3 AND entity_id<>$4",
      [a.orgId, kind, hash(value), e.id],
    );
    if (dupe)
      throw new AppError(
        409,
        `Potential duplicate ${e.type}: ${kind.replaceAll("_", " ")} matches an existing profile. Review before proceeding.`,
        "duplicate",
      );
    try {
      await db.query(
        "INSERT INTO entity_identifiers(organization_id,entity_id,kind,value_hash) VALUES($1,$2,$3,$4)",
        [a.orgId, e.id, kind, hash(value)],
      );
    } catch (err) {
      if ((err as { code: string }).code === "23505")
        throw new AppError(
          409,
          "A matching profile was created concurrently. Review existing records.",
          "duplicate",
        );
      throw err;
    }
  }
}
async function persistProfile(db: DB, a: Actor, e: Entity, p: Entity) {
  const visible = { ...p },
    secret: Entity = {};
  for (const k of sensitiveKeys) {
    if (visible[k]) secret[k] = visible[k];
    delete visible[k];
  }
  await db.query(
    "UPDATE entities SET name=$2,profile=$3,protected_data=$4,updated_at=now() WHERE id=$1",
    [
      e.id,
      p.full_name || p.legal_name || e.name,
      JSON.stringify(visible),
      Object.keys(secret).length ? encrypt(secret) : null,
    ],
  );
}
async function policy(db: DB, type: string, name: string) {
  const p = await one(
    db,
    "SELECT * FROM organization_policies WHERE entity_type=$1 AND lower(name)=lower($2) AND active=true",
    [type, name],
  );
  if (!p)
    throw new AppError(400, `No approved ${type} policy exists for ${name}.`);
  p.configuration = policyConfig.parse(p.configuration);
  return p;
}
export async function onboard(
  a: Actor,
  type: "employee" | "vendor",
  input: unknown,
) {
  requireRole(a, managementRoles(type));
  const parsed =
    type === "employee"
      ? employeeSchema.parse(input)
      : vendorSchema.parse(input);
  const p = parsed as Entity;
  let replay = false;
  const created = await tenant(a, async (db) => {
    // Serialize only same organization/key/name creation; inventory is independently locked.
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      a.orgId + ":create:" + p.idempotency_key,
    ]);
    const existing = await one(
      db,
      "SELECT * FROM onboarding_workflows WHERE idempotency_key=$1",
      [p.idempotency_key],
    );
    const fingerprint = hash(stable({ type, ...p }));
    if (existing) {
      if (existing.request_hash !== fingerprint)
        throw new AppError(
          409,
          "This idempotency key was already used with different input.",
          "idempotency_conflict",
        );
      replay = true;
      return existing;
    }
    const pol = await policy(db, type, p.designation || p.category);
    const config = pol.configuration;
    if (type === "employee") {
      const dep = await one(db, "SELECT * FROM departments WHERE id=$1", [
        config.department_id,
      ]);
      const mgr = await one(
        db,
        "SELECT * FROM managers WHERE id=$1 AND active=true AND department_id=$2",
        [config.manager_id, config.department_id],
      );
      if (!dep || !mgr)
        throw new AppError(
          409,
          "Approved department or reporting manager is unavailable. Ask an owner to correct the policy.",
        );
      if (p.department && norm(p.department) !== norm(dep.name))
        throw new AppError(
          403,
          "Department must follow the approved role policy.",
        );
      if (
        p.reporting_manager &&
        ![mgr.full_name, mgr.title].some(
          (v) => norm(v) === norm(p.reporting_manager),
        )
      )
        throw new AppError(
          403,
          "Reporting manager must follow the approved role policy.",
        );
      p.department_id = dep.id;
      p.manager_id = mgr.id;
    } else {
      p.payment_terms = config.payment_terms;
      p.currency = config.currency;
    }
    const { idempotency_key, evidence, ...profile } = p;
    void idempotency_key;
    const code = `${type === "employee" ? "EMP" : "VEN"}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const name = profile.full_name || profile.legal_name;
    const e = await one(
      db,
      "INSERT INTO entities(organization_id,type,code,name,policy_id,profile,source) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",
      [a.orgId, type, code, name, pol.id, "{}", a.source],
    );
    await identifiers(db, a, e!, profile);
    await persistProfile(db, a, e!, profile);
    for (const ev of evidence) await addEvidence(db, a, { ...e!, profile }, ev);
    const w = await one(
      db,
      "INSERT INTO onboarding_workflows(organization_id,entity_id,entity_type,policy_version,policy_snapshot,idempotency_key,request_hash,source) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
      [
        a.orgId,
        e!.id,
        type,
        pol.version,
        JSON.stringify(config),
        p.idempotency_key,
        fingerprint,
        a.source,
      ],
    );
    for (const [i, [op, deps]] of (type === "employee"
      ? employeeOps
      : vendorOps
    ).entries())
      await db.query(
        "INSERT INTO workflow_steps(organization_id,workflow_id,operation,position,dependencies,idempotency_key) VALUES($1,$2,$3,$4,$5,$6)",
        [a.orgId, w!.id, op, i, deps, `${w!.id}:${op}:1`],
      );
    await audit(db, a, `${type}.created`, e!.id, {
      code,
      policy_version: pol.version,
      source: a.source,
    });
    return w!;
  });
  const execution = await executeWorkflow(a, created.id);
  return { ...execution, replayed: replay };
}
async function addEvidence(
  db: DB,
  a: Actor,
  e: Entity,
  ev: z.infer<typeof evidenceSchema>,
  documentId?: string,
) {
  const conflicts: Entity[] = [];
  for (const [key, value] of Object.entries(ev.fields))
    if (
      e.profile[key] != null &&
      value != null &&
      String(e.profile[key]) !== String(value)
    )
      conflicts.push({
        field: key,
        reason: "Conflicts with stored profile; review required",
      });
  const fields = { ...ev.fields },
    sources = { ...ev.sources };
  const protectedFields: Entity = {};
  for (const k of sensitiveKeys)
    if (fields[k] != null) {
      protectedFields[k] = fields[k];
      fields[k] = "[encrypted in profile/evidence]";
    }
  const sourceData = {
    ...sources,
    _document_kind: ev.kind,
    _external_reference: ev.reference,
    _original_stored: !!documentId,
    ...(Object.keys(protectedFields).length
      ? { _protected_fields: encrypt(protectedFields) }
      : {}),
  };
  await db.query(
    "INSERT INTO extracted_evidence(organization_id,entity_id,document_id,fields,sources,notes,conflicts) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      a.orgId,
      e.id,
      documentId || null,
      JSON.stringify(fields),
      JSON.stringify(sourceData),
      ev.notes,
      JSON.stringify(conflicts),
    ],
  );
  if (documentId)
    await db.query(
      "UPDATE documents SET extracted_fields=$2,status='processed_unverified' WHERE id=$1",
      [documentId, JSON.stringify(maskProfile(ev.fields))],
    );
}
const registry: Record<string, (c: Context) => Promise<OperationResult>> = {
  async create_record({ e }) {
    return complete(
      `${e.type === "employee" ? "Employee" : "Vendor"} record created: ${e.code}.`,
      { entity_id: e.id, code: e.code },
    );
  },
  async assign_department({ db, e }) {
    const mgr = await one(
      db,
      "SELECT * FROM managers WHERE id=$1 AND department_id=$2 AND active=true",
      [e.profile.manager_id, e.profile.department_id],
    );
    const dep = await one(db, "SELECT * FROM departments WHERE id=$1", [
      e.profile.department_id,
    ]);
    if (!mgr || !dep)
      return blocked("Approved manager or department is unavailable.");
    return complete(`Assigned to ${dep.name} under ${mgr.full_name}.`, {
      department_id: dep.id,
      manager_id: mgr.id,
    });
  },
  async validate_documents({ db, e, p }) {
    const evidence = (
      await db.query(
        "SELECT fields,sources,conflicts FROM extracted_evidence WHERE entity_id=$1",
        [e.id],
      )
    ).rows;
    const uploads = (
      await db.query(
        "SELECT kind,status FROM documents WHERE entity_id=$1 AND origin='uploaded'",
        [e.id],
      )
    ).rows;
    const present = new Set([
      ...evidence.map((v) => v.sources._document_kind),
      ...uploads
        .filter((d) => d.status === "processed_unverified")
        .map((d) => d.kind),
    ]);
    const missingFields = p.required_fields.filter(
      (f: string) => !e.profile[f],
    );
    const missingDocs = p.required_documents.filter(
      (d: string) => !present.has(d),
    );
    const conflicts = evidence.flatMap((v) => v.conflicts);
    if (missingFields.length || missingDocs.length || conflicts.length)
      return blocked(
        "Required information or document review is outstanding.",
        {
          missing_fields: missingFields,
          missing_documents: missingDocs,
          conflicts,
          independent_verification: false,
        },
      );
    return complete(
      "Required document fields are present and format-validated. Authenticity has not been independently verified.",
      { evidence_count: evidence.length, independent_verification: false },
    );
  },
  async reserve_asset({ db, a, e, p }) {
    const prior = await one(
      db,
      "SELECT aa.*,a.code,a.category,a.location FROM asset_assignments aa JOIN assets a ON a.id=aa.asset_id WHERE aa.employee_id=$1 AND aa.status<>'released'",
      [e.id],
    );
    if (
      prior &&
      prior.category === p.asset_category &&
      prior.location === e.profile.location
    )
      return complete(
        `Laptop ${prior.code} ${prior.status}. Physical handover is separate.`,
        { assignment_id: prior.id, asset_id: prior.asset_id, code: prior.code },
      );
    if (prior) {
      await db.query(
        "UPDATE asset_assignments SET status='released',released_at=now() WHERE id=$1",
        [prior.id],
      );
      await db.query("UPDATE assets SET status='available' WHERE id=$1", [
        prior.asset_id,
      ]);
      await audit(db, a, "asset.released_for_reconciliation", e.id, {
        asset_id: prior.asset_id,
      });
    }
    const asset = await one(
      db,
      "SELECT * FROM assets WHERE category=$1 AND location=$2 AND status='available' ORDER BY code FOR UPDATE SKIP LOCKED LIMIT 1",
      [p.asset_category, e.profile.location],
    );
    if (!asset)
      return blocked(
        "No eligible laptop is available at this location. Add inventory or retry after a release.",
      );
    const allocation = await one(
      db,
      "INSERT INTO asset_assignments(organization_id,asset_id,employee_id,status) VALUES($1,$2,$3,'reserved') RETURNING id",
      [a.orgId, asset.id, e.id],
    );
    await db.query("UPDATE assets SET status='reserved' WHERE id=$1", [
      asset.id,
    ]);
    await audit(db, a, "asset.reserved", e.id, {
      asset_id: asset.id,
      code: asset.code,
    });
    return complete(
      `Laptop ${asset.code} reserved. Physical handover is pending.`,
      { asset_id: asset.id, assignment_id: allocation!.id, code: asset.code },
    );
  },
  async create_account({ db, a, e }) {
    const identifier = `${
      e.name
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, ".")
        .replace(/^\.|\.$/g, "") || "employee"
    }.${e.code.toLowerCase()}`;
    const row = await one(
      db,
      "INSERT INTO internal_accounts(organization_id,employee_id,identifier) VALUES($1,$2,$3) ON CONFLICT(organization_id,employee_id) DO UPDATE SET identifier=EXCLUDED.identifier RETURNING *",
      [a.orgId, e.id, identifier],
    );
    return complete(
      "Internal OnboardFlow identity created. No external mailbox has been provisioned.",
      { account_id: row!.id, identifier: row!.identifier },
    );
  },
  async grant_access({ db, a, e, p }) {
    const apps = (
      await db.query(
        "SELECT * FROM applications WHERE enabled=true AND slug=ANY($1::text[])",
        [p.applications],
      )
    ).rows;
    if (apps.length !== p.applications.length)
      return blocked(
        "A policy-required internal application is missing or disabled.",
      );
    await db.query(
      "UPDATE access_grants SET status='revoked' WHERE employee_id=$1 AND application_id NOT IN (SELECT id FROM applications WHERE slug=ANY($2::text[]))",
      [e.id, p.applications],
    );
    for (const app of apps)
      await db.query(
        "INSERT INTO access_grants(organization_id,employee_id,application_id,permission_role) VALUES($1,$2,$3,'member') ON CONFLICT(employee_id,application_id) DO UPDATE SET status='active',permission_role='member'",
        [a.orgId, e.id, app.id],
      );
    await audit(db, a, "access.reconciled", e.id, {
      applications: p.applications,
    });
    return complete(
      "Policy-approved internal application permissions granted and enforced.",
      { applications: p.applications },
    );
  },
  async payroll_setup({ db, a, e, p }) {
    if (
      !e.profile.annual_ctc_minor ||
      !e.profile.compensation_approval_reference
    )
      return blocked(
        "Approved compensation and its approval reference are required.",
      );
    const row = await one(
      db,
      "INSERT INTO payroll_profiles(organization_id,employee_id,annual_ctc_minor,currency,effective_date) VALUES($1,$2,$3,$4,$5) ON CONFLICT(organization_id,employee_id) DO UPDATE SET annual_ctc_minor=EXCLUDED.annual_ctc_minor,currency=EXCLUDED.currency,effective_date=EXCLUDED.effective_date,components=NULL,setup_status='breakdown_incomplete' RETURNING id",
      [
        a.orgId,
        e.id,
        e.profile.annual_ctc_minor,
        p.currency,
        e.profile.joining_date,
      ],
    );
    return complete(
      "Internal payroll setup created. Compensation breakdown is incomplete; no payments or external registration.",
      {
        payroll_id: row!.id,
        annual_ctc_minor: e.profile.annual_ctc_minor,
        breakdown_status: "incomplete",
      },
    );
  },
  async schedule_orientation({ db, a, e, p }) {
    // Single synthetic orientation resource; serialize slot selection across workers.
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      a.orgId + ":orientation",
    ]);
    let start = new Date(`${e.profile.joining_date}T10:00:00+05:30`);
    // Honor the supplied date, including a Sunday demo date; collision shifts to the
    // next free hour, with an 18:00 local boundary and next-day rollover.
    for (let tries = 0; tries < 240; tries++) {
      const end = new Date(+start + p.orientation_minutes * 60000);
      const conflict = await one(
        db,
        "SELECT id FROM calendar_events WHERE resource='orientation' AND entity_id<>$1 AND status='scheduled' AND start_time<$3 AND end_time>$2",
        [e.id, start.toISOString(), end.toISOString()],
      );
      if (!conflict) {
        const row = await one(
          db,
          "INSERT INTO calendar_events(organization_id,entity_id,title,resource,start_time,end_time,materials) VALUES($1,$2,$3,'orientation',$4,$5,$6) ON CONFLICT(organization_id,entity_id) DO UPDATE SET start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,title=EXCLUDED.title,status='scheduled' RETURNING id",
          [
            a.orgId,
            e.id,
            `${e.name} · New joiner orientation`,
            start.toISOString(),
            end.toISOString(),
            "Welcome guide, information security and employee handbook",
          ],
        );
        return complete(
          "Internal orientation scheduled. Attendance is pending.",
          {
            event_id: row!.id,
            start_time: start.toISOString(),
            end_time: end.toISOString(),
          },
        );
      }
      start = new Date(+start + 3600000);
      const localHour = new Date(+start + 330 * 60000).getUTCHours();
      if (localHour >= 17)
        start = new Date(
          +new Date(start.toISOString().slice(0, 10) + "T10:00:00+05:30") +
            86400000,
        );
    }
    return blocked(
      "No orientation slot is available in the bounded scheduling window.",
    );
  },
  async apply_payment_terms({ db, a, e, p }) {
    e.profile.payment_terms = p.payment_terms;
    e.profile.currency = p.currency;
    await persistProfile(db, a, e, e.profile);
    return complete(`Applied organization payment terms: ${p.payment_terms}.`, {
      payment_terms: p.payment_terms,
    });
  },
  async generate_documents({ db, a, e }) {
    const org = await one(db, "SELECT * FROM organizations WHERE id=$1", [
      a.orgId,
    ]);
    const dep = e.profile.department_id
      ? await one(db, "SELECT name FROM departments WHERE id=$1", [
          e.profile.department_id,
        ])
      : null;
    const mgr = e.profile.manager_id
      ? await one(db, "SELECT full_name FROM managers WHERE id=$1", [
          e.profile.manager_id,
        ])
      : null;
    const asset = await one(
      db,
      "SELECT a.code FROM assets a JOIN asset_assignments aa ON aa.asset_id=a.id WHERE aa.employee_id=$1 AND aa.status<>'released'",
      [e.id],
    );
    const values: Record<string, string> = {
      ...Object.fromEntries(
        Object.entries(e.profile).map(([k, v]) => [k, String(v)]),
      ),
      name: e.name,
      code: e.code,
      organization: org!.name,
      department: dep?.name || "",
      manager: mgr?.full_name || "",
      asset: asset?.code || "No eligible asset reserved",
      annual_ctc: e.profile.annual_ctc_minor
        ? `${org!.currency} ${(e.profile.annual_ctc_minor / 100).toLocaleString("en-IN")}`
        : "",
    };
    const kinds =
      e.type === "employee"
        ? [
            "offer_letter",
            "joining_letter",
            "welcome_letter",
            "confidentiality",
            "employment_sheet",
            ...(asset ? ["asset_acknowledgement"] : []),
          ]
        : ["vendor_agreement", "vendor_welcome"];
    const ids = await generateDocuments(db, a, e, kinds, values);
    return complete(
      `${ids.length} downloadable PDF documents generated. Required acceptance remains pending.`,
      { document_ids: ids },
    );
  },
  async create_portal(c) {
    const existing = await one(
      c.db,
      "SELECT id FROM portal_invitations WHERE entity_id=$1 AND revoked_at IS NULL AND expires_at>now() LIMIT 1",
      [c.e.id],
    );
    if (existing)
      return complete("Secure self-service portal invitation already exists.", {
        invitation_id: existing.id,
      });
    const invite = await createInvitation(c.db, c.a, c.e.id);
    c.portalUrl = invite.url;
    return complete(
      "Secure scoped self-service portal created. Invitation expires in 7 days.",
      { invitation_id: invite.id, expires_at: invite.expires_at },
    );
  },
  async welcome_notification({ db, a, e }) {
    const event = await one(
      db,
      "SELECT start_time FROM calendar_events WHERE entity_id=$1",
      [e.id],
    );
    const mgr = e.profile.manager_id
      ? await one(db, "SELECT full_name FROM managers WHERE id=$1", [
          e.profile.manager_id,
        ])
      : null;
    const message =
      e.type === "employee"
        ? `Welcome ${e.name}. Role: ${e.profile.designation}. Join on ${e.profile.joining_date} in ${e.profile.location}. Reporting manager: ${mgr?.full_name || "Required"}. Orientation: ${event ? new Date(event.start_time).toISOString() : "Scheduling pending"}. Your organization will provide your secure invitation. Portal: ${origin()}${portalPath({ id: e.id, name: e.name, type: e.type })}. Review documents, submit missing information and record your formalities in the portal.`
        : `Welcome ${e.name}. Category: ${e.profile.category}. Payment terms: ${e.profile.payment_terms}. Your organization will provide your secure invitation. Portal: ${origin()}${portalPath({ id: e.id, name: e.name, type: e.type })}. Submit missing documents and review the agreement. Activation remains subject to policy.`;
    const n = await one(
      db,
      "INSERT INTO notifications(organization_id,entity_id,subject,message,revision) VALUES($1,$2,$3,$4,$5) ON CONFLICT(entity_id,revision,subject) DO UPDATE SET message=EXCLUDED.message RETURNING id",
      [
        a.orgId,
        e.id,
        e.revision > 1
          ? "Updated onboarding instructions"
          : "Welcome to BrightWave Technologies",
        message,
        e.revision,
      ],
    );
    return complete(
      "Internal welcome notification recorded. External email delivery is not configured.",
      {
        notification_id: n!.id,
        channel: "internal",
        delivery_status: "recorded",
      },
    );
  },
  async employment_formalities({ db, e }) {
    const docs = await pendingAgreements(db, e.id);
    const asset = await one(
      db,
      "SELECT id FROM asset_assignments WHERE employee_id=$1 AND status='reserved'",
      [e.id],
    );
    const event = await one(
      db,
      "SELECT id FROM calendar_events WHERE entity_id=$1 AND status<>'attended'",
      [e.id],
    );
    const actions = [
      ...docs.map((d) => `Accept ${d.title}`),
      ...(asset ? ["Physical asset handover"] : []),
      ...(event ? ["Orientation attendance"] : []),
    ];
    return actions.length
      ? blocked("Employee formalities remain pending.", {
          remaining_actions: actions,
        })
      : complete("Required employment formalities recorded.");
  },
  async activate_vendor({ db, e, p }) {
    if (p.independent_bank_verification || p.independent_tax_verification)
      return blocked(
        "Policy requires independent verification. No authorized external verification integration is configured.",
        { waiting_for: "external_system" },
      );
    const reviews = (
      await db.query(
        "SELECT kind,status FROM approvals WHERE entity_id=$1 AND entity_revision=$2",
        [e.id, e.revision],
      )
    ).rows;
    const required = [
      ...p.required_reviews,
      ...(e.profile.annual_contract_minor == null ||
      e.profile.annual_contract_minor > p.approval_threshold_minor
        ? ["commercial_approval"]
        : []),
    ];
    const remaining = required.filter(
      (r: string) =>
        !reviews.some((v) => v.kind === r && v.status === "approved"),
    );
    if (remaining.length)
      return blocked(
        "Authorized organization review or approval is required.",
        { required_approvals: remaining, waiting_for: "human_approval" },
      );
    const docs = await pendingAgreements(db, e.id);
    if (p.requires_agreement && docs.length)
      return blocked("Vendor agreement acceptance is required.", {
        remaining_actions: docs.map((d) => `Accept ${d.title}`),
        waiting_for: "vendor_action",
      });
    await db.query(
      "UPDATE entities SET status='active',updated_at=now() WHERE id=$1",
      [e.id],
    );
    return complete(
      "Vendor activated under organization policy. This grants no transaction permissions.",
      { vendor_id: e.id },
    );
  },
};
async function pendingAgreements(db: DB, id: string) {
  return (
    await db.query(
      "SELECT DISTINCT ON(kind) id,kind,title,accepted_at,requires_acceptance FROM documents WHERE entity_id=$1 AND origin='generated' ORDER BY kind,version DESC",
      [id],
    )
  ).rows.filter((d) => d.requires_acceptance && !d.accepted_at);
}
async function runInTransaction(db: DB, a: Actor, id: string) {
  let w = await one(db, "SELECT * FROM onboarding_workflows WHERE id=$1", [id]);
  if (!w) throw new AppError(404, "Workflow not found.");
  const e = hydrate(
    (await one(db, "SELECT * FROM entities WHERE id=$1 FOR UPDATE", [
      w.entity_id,
    ]))!,
  );
  w = (await one(
    db,
    "SELECT * FROM onboarding_workflows WHERE id=$1 FOR UPDATE",
    [id],
  ))!;
  requireRole(
    a,
    a.role === "portal" && a.entityId === e.id
      ? ["portal"]
      : managementRoles(e.type),
  );
  if (w.status === "cancelled")
    throw new AppError(409, "Cancelled workflows cannot execute.");
  await db.query(
    "UPDATE onboarding_workflows SET status='running',started_at=coalesce(started_at,now()) WHERE id=$1",
    [id],
  );
  const steps = (
    await db.query(
      "SELECT * FROM workflow_steps WHERE workflow_id=$1 ORDER BY position",
      [id],
    )
  ).rows;
  const c: Context = { db, a, e, w, p: w.policy_snapshot };
  for (const step of steps) {
    if (["completed", "not_applicable", "skipped"].includes(step.status))
      continue;
    const failedDependency = step.dependencies.find(
      (d: string) =>
        !steps.some(
          (s) =>
            s.operation === d &&
            ["completed", "not_applicable"].includes(s.status),
        ),
    );
    let result: OperationResult;
    if (failedDependency)
      result = blocked(
        `Waiting for ${failedDependency.replaceAll("_", " ")}.`,
        { dependency: failedDependency },
      );
    else {
      if (step.status === "failed" && step.attempt_count >= 3) continue;
      await db.query("SAVEPOINT operation");
      try {
        result = await registry[step.operation](c);
        await db.query("RELEASE SAVEPOINT operation");
      } catch (err) {
        await db.query("ROLLBACK TO SAVEPOINT operation");
        await db.query("RELEASE SAVEPOINT operation");
        const message =
          err instanceof AppError
            ? err.message
            : "Operation failed. No changes from this attempt were saved; retry up to three attempts.";
        await db.query(
          "UPDATE workflow_steps SET status='failed',attempt_count=attempt_count+1,error_message=$2,started_at=now() WHERE id=$1",
          [step.id, message],
        );
        step.status = "failed";
        await db.query(
          "INSERT INTO execution_events(organization_id,workflow_id,operation,status,message) VALUES($1,$2,$3,'failed',$4)",
          [a.orgId, id, step.operation, message],
        );
        continue;
      }
    }
    // A newly available asset can resume after the other setup steps succeeded.
    // Ensure acknowledgement generation runs in that same recovery pass.
    if (step.operation === "reserve_asset" && result.status === "completed") {
      const docs = steps.find((s) => s.operation === "generate_documents");
      if (docs?.status === "completed") {
        docs.status = "queued";
        await db.query(
          "UPDATE workflow_steps SET status='queued' WHERE id=$1",
          [docs.id],
        );
      }
    }
    step.status = result.status;
    step.output_reference = result.data || {};
    await db.query(
      "UPDATE workflow_steps SET status=$2,attempt_count=attempt_count+1,input_reference=$3,output_reference=$4,error_message=$5,started_at=now(),completed_at=CASE WHEN $2='completed' THEN now() ELSE NULL END WHERE id=$1",
      [
        step.id,
        result.status,
        JSON.stringify({
          entity_revision: e.revision,
          policy_version: w.policy_version,
        }),
        JSON.stringify(result.data || {}),
        result.status === "blocked" ? result.message : null,
      ],
    );
    await db.query(
      "INSERT INTO execution_events(organization_id,workflow_id,operation,status,message,result) VALUES($1,$2,$3,$4,$5,$6)",
      [
        a.orgId,
        id,
        step.operation,
        result.status,
        result.message,
        JSON.stringify(result.data || {}),
      ],
    );
  }
  const automated = steps.filter((s) => !formalities.has(s.operation));
  const successful = (s: Entity) =>
    ["completed", "not_applicable", "skipped"].includes(s.status);
  const setup = automated.every(successful)
    ? "completed"
    : automated.some((s) => s.status === "failed")
      ? "failed"
      : "partially_completed";
  const finished = steps.every(successful);
  const pending = steps.filter((s) => !successful(s));
  let state = finished
    ? "completed"
    : steps.some((s) => s.status === "failed")
      ? "failed"
      : pending.some(
            (s) => s.output_reference?.waiting_for === "external_system",
          )
        ? "waiting_for_external_system"
        : pending.some(
              (s) => s.output_reference?.waiting_for === "human_approval",
            )
          ? "waiting_for_human_approval"
          : "waiting_for_information";
  if (e.type === "employee" && finished)
    await db.query("UPDATE entities SET status='active' WHERE id=$1", [e.id]);
  const progress = Math.round(
    (100 * steps.filter(successful).length) / steps.length,
  );
  await db.query(
    "UPDATE onboarding_workflows SET status=$2,setup_status=$3,progress=$4,completed_at=CASE WHEN $2='completed' THEN now() ELSE NULL END WHERE id=$1",
    [id, state, setup, progress],
  );
  await audit(db, a, "workflow.executed", e.id, {
    workflow_id: id,
    setup_status: setup,
    status: state,
  });
  return { portal_url: c.portalUrl };
}
export async function executeWorkflow(a: Actor, id: string) {
  const result = await tenant(a, (db) => runInTransaction(db, a, id));
  const status = await getStatus(a, { workflow_id: id });
  return { ...status, ...result };
}
export async function retryWorkflow(a: Actor, id: string) {
  return executeWorkflow(a, id);
}
export async function createInvitation(db: DB, a: Actor, entityId: string) {
  const e = await one(db, "SELECT id,name,type FROM entities WHERE id=$1", [
    entityId,
  ]);
  if (!e) throw new AppError(404, "Profile not found.");
  await db.query(
    "UPDATE portal_invitations SET revoked_at=now() WHERE entity_id=$1 AND revoked_at IS NULL",
    [entityId],
  );
  const raw = token();
  const r = await one(
    db,
    "INSERT INTO portal_invitations(organization_id,entity_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days') RETURNING id,expires_at",
    [a.orgId, entityId, hash(raw)],
  );
  await audit(db, a, "portal.invitation_issued", entityId, {
    invitation_id: r!.id,
  });
  return {
    id: r!.id as string,
    expires_at: r!.expires_at as string,
    url:
      origin() +
      portalPath({ id: e.id, name: e.name, type: e.type }) +
      "#" +
      raw,
  };
}
export async function getStatus(
  a: Actor,
  query: { entity_id?: string; workflow_id?: string },
) {
  return tenant(a, async (db) => {
    const w = await one(
      db,
      "SELECT * FROM onboarding_workflows WHERE " +
        (query.workflow_id ? "id=$1" : "entity_id=$1"),
      [query.workflow_id || query.entity_id],
    );
    let e = await one(db, "SELECT * FROM entities WHERE id=$1", [
      w?.entity_id || query.entity_id,
    ]);
    if (!e) throw new AppError(404, "Profile not found.");
    if (a.role === "portal" && a.entityId !== e.id)
      throw new AppError(
        403,
        "This portal does not grant access to that profile.",
      );
    if (a.role !== "portal")
      requireRole(
        a,
        e.type === "employee"
          ? ["hr", "it", "finance", "reviewer"]
          : ["finance", "procurement", "reviewer"],
      );
    e = hydrate(e);
    const scope = [e.id];
    const [
      steps,
      documents,
      assets,
      access,
      payroll,
      calendar,
      notifications,
      history,
      audits,
      evidence,
      approvals,
    ] = await serial([
      () =>
        db.query(
          "SELECT * FROM workflow_steps WHERE workflow_id=$1 ORDER BY position",
          [w?.id],
        ),
      () =>
        db.query(
          "SELECT id,kind,title,filename,mime_type,version,origin,status,entity_revision,requires_acceptance,accepted_at,created_at,source_metadata FROM documents WHERE entity_id=$1 ORDER BY kind,version DESC",
          scope,
        ),
      () =>
        db.query(
          "SELECT aa.*,a.code,a.name,a.category,a.location,a.specifications FROM asset_assignments aa JOIN assets a ON a.id=aa.asset_id WHERE aa.employee_id=$1 ORDER BY aa.assigned_at DESC",
          scope,
        ),
      () =>
        db.query(
          "SELECT g.id,g.status,g.permission_role,app.name,app.slug FROM access_grants g JOIN applications app ON app.id=g.application_id WHERE g.employee_id=$1",
          scope,
        ),
      () =>
        ["owner", "hr", "finance", "reviewer", "portal"].includes(a.role)
          ? db.query(
              "SELECT * FROM payroll_profiles WHERE employee_id=$1",
              scope,
            )
          : Promise.resolve({ rows: [] }),
      () => db.query("SELECT * FROM calendar_events WHERE entity_id=$1", scope),
      () =>
        db.query(
          "SELECT * FROM notifications WHERE entity_id=$1 ORDER BY created_at DESC",
          scope,
        ),
      () =>
        db.query(
          "SELECT * FROM execution_events WHERE workflow_id=$1 ORDER BY created_at DESC LIMIT 100",
          [w?.id],
        ),
      () =>
        a.role === "portal"
          ? Promise.resolve({ rows: [] })
          : db.query(
              "SELECT * FROM audit_logs WHERE entity_id=$1 ORDER BY created_at DESC LIMIT 100",
              scope,
            ),
      () =>
        db.query(
          "SELECT id,document_id,fields,sources,notes,conflicts,created_at FROM extracted_evidence WHERE entity_id=$1",
          scope,
        ),
      () =>
        db.query(
          "SELECT id,kind,status,entity_revision,evidence,created_at FROM approvals WHERE entity_id=$1",
          scope,
        ),
    ] as const);
    const cleanEvidence = evidence.rows.map((r) => {
      const { _protected_fields, ...sources } = r.sources;
      void _protected_fields;
      return { ...r, sources, fields: maskProfile(r.fields) };
    });
    const result = {
      entity: publicEntity(e, a),
      organization_name: (await one(
        db,
        "SELECT name FROM organizations WHERE id=$1",
        [a.orgId],
      ))!.name,
      workflow: w || null,
      steps: steps.rows,
      documents: documents.rows,
      assets: assets.rows,
      access: access.rows,
      payroll: payroll.rows,
      calendar: calendar.rows,
      notifications: notifications.rows,
      history: history.rows,
      audits: audits.rows,
      evidence: a.role === "it" ? [] : cleanEvidence,
      approvals: approvals.rows,
      profile_url: `${origin()}/app/${e.type === "employee" ? "employees" : "vendors"}/${e.id}`,
      remaining_actions: steps.rows
        .filter((s) => s.status === "blocked")
        .map((s) => ({
          operation: s.operation,
          reason: s.error_message,
          ...s.output_reference,
        })),
      capabilities: {
        external_email: "not_configured",
        external_mailbox: "unsupported",
        bank_verification: "not_configured",
        government_verification: "not_configured",
        payroll_disbursement: "unsupported",
      },
    };
    return safeJson(a.role === "it" ? redactFinancial(result) : result);
  });
}
export function reconciliationPreview(type: string, changes: Entity) {
  const keys = Object.keys(changes);
  const affected = new Set([
    "validate_documents",
    "generate_documents",
    "welcome_notification",
    type === "employee" ? "employment_formalities" : "activate_vendor",
  ]);
  if (
    keys.some((k) =>
      ["designation", "location", "department", "reporting_manager"].includes(
        k,
      ),
    )
  )
    for (const op of [
      "assign_department",
      "reserve_asset",
      "create_account",
      "grant_access",
      "payroll_setup",
      "schedule_orientation",
    ])
      affected.add(op);
  if (
    keys.some((k) =>
      [
        "joining_date",
        "annual_ctc_minor",
        "compensation_approval_reference",
      ].includes(k),
    )
  )
    for (const op of ["payroll_setup", "schedule_orientation"])
      affected.add(op);
  if (keys.includes("category")) affected.add("apply_payment_terms");
  return {
    changed_fields: keys,
    affected_operations: [...affected],
    signed_documents:
      "Previous accepted versions remain immutable. A new version may require acceptance.",
    reviews: "Vendor changes invalidate prior reviews and approvals.",
  };
}
export async function updateEntity(
  a: Actor,
  id: string,
  revision: number,
  changes: unknown,
) {
  const result = await tenant(a, async (db) => {
    const raw = await one(db, "SELECT * FROM entities WHERE id=$1 FOR UPDATE", [
      id,
    ]);
    if (!raw) throw new AppError(404, "Profile not found.");
    if (a.role === "portal") {
      if (a.entityId !== id) throw new AppError(403, "Portal scope mismatch.");
      const keys = Object.keys(changes as Entity);
      const allowed =
        raw.type === "employee"
          ? ["personal_email", "phone"]
          : [
              "contact_email",
              "contact_phone",
              "contact_person",
              "registered_address",
            ];
      if (keys.some((k) => !allowed.includes(k)))
        throw new AppError(
          403,
          "This field requires an organization administrator.",
        );
    } else requireRole(a, managementRoles(raw.type));
    if (raw.revision !== revision)
      throw new AppError(
        409,
        "This profile has changed. Reload it before saving.",
        "revision_conflict",
      );
    const patch = (raw.type === "employee" ? employeePatch : vendorPatch).parse(
      changes,
    ) as Entity;
    if (!Object.keys(patch).length)
      throw new AppError(400, "No profile changes supplied.");
    const current = hydrate(raw);
    const merged = { ...current.profile, ...patch };
    const pol = await policy(
      db,
      raw.type,
      merged.designation || merged.category,
    );
    if (raw.type === "employee") {
      const d = await one(db, "SELECT name FROM departments WHERE id=$1", [
        pol.configuration.department_id,
      ]);
      const m = await one(
        db,
        "SELECT full_name,title FROM managers WHERE id=$1 AND active=true AND department_id=$2",
        [pol.configuration.manager_id, pol.configuration.department_id],
      );
      if (!d || !m)
        throw new AppError(
          409,
          "Approved department or manager is unavailable.",
        );
      if (patch.department && norm(patch.department) !== norm(d.name))
        throw new AppError(
          403,
          "Department override is not permitted by the approved role policy.",
        );
      if (
        patch.reporting_manager &&
        ![m.full_name, m.title].some(
          (v) => norm(v) === norm(patch.reporting_manager),
        )
      )
        throw new AppError(
          403,
          "Manager override is not permitted by the approved role policy.",
        );
      merged.department_id = pol.configuration.department_id;
      merged.manager_id = pol.configuration.manager_id;
      // A compensation change needs its own fresh approval reference.
      if (
        patch.annual_ctc_minor &&
        patch.annual_ctc_minor !== current.profile.annual_ctc_minor &&
        (!patch.compensation_approval_reference ||
          patch.compensation_approval_reference ===
            current.profile.compensation_approval_reference)
      )
        throw new AppError(
          400,
          "A compensation change needs a new approval reference.",
        );
    } else {
      merged.payment_terms = pol.configuration.payment_terms;
      merged.currency = pol.configuration.currency;
    }
    await identifiers(db, a, raw, merged);
    await persistProfile(db, a, raw, merged);
    await db.query(
      "UPDATE entities SET revision=revision+1,policy_id=$2,status='onboarding' WHERE id=$1",
      [id, pol.id],
    );
    const w = await one(
      db,
      "SELECT * FROM onboarding_workflows WHERE entity_id=$1 FOR UPDATE",
      [id],
    );
    const preview = reconciliationPreview(raw.type, patch);
    if (w) {
      await db.query(
        "UPDATE onboarding_workflows SET revision=revision+1,policy_version=$2,policy_snapshot=$3,status='draft',completed_at=NULL WHERE id=$1",
        [w.id, pol.version, JSON.stringify(pol.configuration)],
      );
      await db.query(
        "UPDATE workflow_steps SET status='queued',attempt_count=0,error_message=NULL,completed_at=NULL,idempotency_key=workflow_id::text||':'||operation||':'||$3::text WHERE workflow_id=$1 AND operation=ANY($2::text[])",
        [w.id, preview.affected_operations, raw.revision + 1],
      );
    }
    await audit(db, a, "profile.updated", id, {
      revision_before: raw.revision,
      revision_after: raw.revision + 1,
      changes: Object.fromEntries(
        Object.entries(patch).map(([k, v]) => [
          k,
          {
            before: sensitiveKeys.has(k)
              ? "[masked]"
              : (current.profile[k] ?? null),
            after: sensitiveKeys.has(k) ? "[masked]" : v,
          },
        ]),
      ),
      ...preview,
    });
    return { workflow_id: w?.id, preview };
  });
  return {
    ...(result.workflow_id
      ? await executeWorkflow(a, result.workflow_id)
      : await getStatus(a, { entity_id: id })),
    reconciliation: result.preview,
  };
}
export async function saveExtractedFields(
  a: Actor,
  input: {
    entity_id: string;
    document_id?: string;
    evidence: z.infer<typeof evidenceSchema>;
  },
) {
  requireRole(a, ["hr", "procurement", "finance"]);
  const w = await tenant(a, async (db) => {
    const raw = await one(db, "SELECT * FROM entities WHERE id=$1 FOR UPDATE", [
      input.entity_id,
    ]);
    if (!raw) throw new AppError(404, "Profile not found.");
    requireRole(a, managementRoles(raw.type));
    const e = hydrate(raw);
    const ev = evidenceSchema.parse(input.evidence);
    if (input.document_id) {
      const d = await one(
        db,
        "SELECT id FROM documents WHERE id=$1 AND entity_id=$2 AND origin='uploaded'",
        [input.document_id, e.id],
      );
      if (!d)
        throw new AppError(
          404,
          "Uploaded document does not belong to this profile.",
        );
    }
    // Treat extracted content as data: only recognized profile fields can populate blanks.
    const candidate = { ...e.profile };
    const patch: Entity = {};
    for (const [k, v] of Object.entries(ev.fields))
      if (candidate[k] == null && v != null) patch[k] = v;
    const schema = raw.type === "employee" ? employeePatch : vendorPatch;
    const allowed = Object.keys(schema.shape);
    const clean = Object.fromEntries(
      Object.entries(patch).filter(([k]) => allowed.includes(k)),
    );
    schema.parse(clean);
    Object.assign(candidate, clean);
    await identifiers(db, a, e, candidate);
    await persistProfile(db, a, e, candidate);
    if (Object.keys(clean).length)
      await db.query(
        "UPDATE entities SET revision=revision+1,status='onboarding' WHERE id=$1",
        [e.id],
      );
    await addEvidence(db, a, e, ev, input.document_id);
    const workflow = await one(
      db,
      "SELECT id FROM onboarding_workflows WHERE entity_id=$1",
      [e.id],
    );
    await db.query(
      "UPDATE workflow_steps SET status='queued',attempt_count=0 WHERE workflow_id=$1 AND (operation IN ('validate_documents','employment_formalities','activate_vendor') OR ($2 AND operation IN ('generate_documents','welcome_notification')))",
      [workflow?.id, Object.keys(clean).length > 0],
    );
    await audit(db, a, "document.fields_saved", e.id, {
      document_id: input.document_id || null,
      kind: ev.kind,
      original_stored: !!input.document_id,
      populated_fields: Object.keys(clean),
    });
    return workflow;
  });
  return w
    ? executeWorkflow(a, w.id)
    : getStatus(a, { entity_id: input.entity_id });
}
