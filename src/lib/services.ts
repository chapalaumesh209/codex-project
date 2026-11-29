import { z } from "zod";
import {
  tenant,
  one,
  audit,
  AppError,
  requireRole,
  type Actor,
  serial,
} from "./db";
import { hash } from "./security";
import { policyConfig } from "./schemas";
import {
  executeWorkflow,
  getStatus,
  maskProfile,
  createInvitation,
} from "./workflows";
import { storeUpload } from "./documents";

export const capabilities = {
  employee_records: "implemented",
  vendor_records: "implemented",
  asset_reservation: "implemented",
  internal_identity: "implemented",
  internal_access: "implemented",
  payroll_setup: "implemented",
  pdf_documents: "implemented",
  internal_calendar: "implemented",
  internal_notifications: "implemented",
  external_mailbox: "not_configured",
  external_email: "not_configured",
  government_verification: "not_configured",
  bank_verification: "not_configured",
  external_payroll: "unsupported",
};
export async function organizationContext(a: Actor) {
  if (a.role === "portal")
    throw new AppError(
      403,
      "Organization context requires administrator access.",
    );
  return tenant(a, async (db) => {
    const [org, deps, mgrs, policies, apps] = await serial([
      () => one(db, "SELECT * FROM organizations WHERE id=$1", [a.orgId]),
      () => db.query("SELECT * FROM departments ORDER BY name"),
      () =>
        db.query("SELECT * FROM managers WHERE active=true ORDER BY full_name"),
      () =>
        db.query(
          "SELECT * FROM organization_policies WHERE entity_type='employee' ORDER BY name",
        ),
      () => db.query("SELECT * FROM applications ORDER BY name"),
    ] as const);
    return {
      organization: org,
      departments: deps.rows,
      managers: mgrs.rows,
      policies: policies.rows,
      applications: apps.rows,
      capabilities: { ...capabilities, vendor_records: "disabled" },
      uipath_enabled: a.orgId === process.env.UIPATH_ONBOARDING_ORG_ID,
      actor: { role: a.role, user_id: a.userId },
    };
  });
}
export async function listOnboardings(
  a: Actor,
  filters: {
    type?: string;
    status?: string;
    search?: string;
    department?: string;
    category?: string;
    created_after?: string;
    created_before?: string;
  } = {},
) {
  if (a.role === "portal")
    throw new AppError(
      403,
      "Portal invitations cannot list organization profiles.",
    );
  return tenant(a, async (db) => {
    const result = await db.query(
      `SELECT e.id,e.type,e.code,e.name,e.profile,e.revision,e.status,e.source,e.created_at,e.updated_at,w.id AS workflow_id,w.status AS workflow_status,w.setup_status,w.progress FROM entities e LEFT JOIN onboarding_workflows w ON w.entity_id=e.id WHERE ($1::text IS NULL OR e.type=$1) AND ($2::text IS NULL OR w.status=$2) AND ($3::text IS NULL OR e.name ILIKE '%'||$3||'%' OR e.code ILIKE '%'||$3||'%') AND ($4::text IS NULL OR e.profile->>'department_id'=$4) AND ($5::text IS NULL OR e.profile->>'category'=$5) AND ($6::timestamptz IS NULL OR e.created_at>=$6) AND ($7::timestamptz IS NULL OR e.created_at<=$7) ORDER BY e.created_at DESC LIMIT 200`,
      [
        filters.type || null,
        filters.status || null,
        filters.search || null,
        filters.department || null,
        filters.category || null,
        filters.created_after || null,
        filters.created_before || null,
      ],
    );
    return result.rows
      .filter((e) =>
        a.role === "procurement"
          ? e.type === "vendor"
          : a.role === "it"
            ? e.type === "employee"
            : true,
      )
      .map((e) => {
        const p = maskProfile(e.profile);
        if (!["owner", "hr", "finance", "reviewer"].includes(a.role)) {
          delete p.annual_ctc_minor;
          delete p.compensation_approval_reference;
        }
        return { ...e, profile: p };
      });
  });
}
export async function overview(a: Actor) {
  if (a.role === "portal")
    throw new AppError(403, "Organization access is required.");
  return tenant(a, async (db) => {
    const metrics = await one(
      db,
      `SELECT (SELECT count(*)::int FROM entities WHERE type='employee') AS employees,(SELECT count(*)::int FROM onboarding_workflows WHERE entity_type='employee' AND status NOT IN ('completed','cancelled')) AS ongoing,(SELECT count(*)::int FROM onboarding_workflows WHERE entity_type='employee' AND setup_status='completed') AS setups_completed,(SELECT count(*)::int FROM workflow_steps WHERE workflow_id IN (SELECT id FROM onboarding_workflows WHERE entity_type='employee') AND status IN ('failed','blocked')) AS blocked,(SELECT count(*)::int FROM assets WHERE status='available') AS available_assets,(SELECT count(*)::int FROM workflow_steps WHERE workflow_id IN (SELECT id FROM onboarding_workflows WHERE entity_type='employee') AND status='completed') AS operations,(SELECT round(avg(extract(epoch FROM (completed_at-started_at)))::numeric,2) FROM onboarding_workflows WHERE entity_type='employee' AND completed_at IS NOT NULL) AS average_completion_seconds`,
    );
    const feed = (
      await db.query(
        "SELECT ev.*,e.name,e.code,e.type FROM execution_events ev JOIN onboarding_workflows w ON w.id=ev.workflow_id JOIN entities e ON e.id=w.entity_id WHERE e.type='employee' ORDER BY ev.created_at DESC LIMIT 12",
      )
    ).rows;
    const trend = (
      await db.query(
        "SELECT date_trunc('day',created_at)::date AS day,count(*)::int AS workflows,count(*) FILTER(WHERE status='completed')::int AS completed FROM onboarding_workflows WHERE entity_type='employee' GROUP BY 1 ORDER BY 1 DESC LIMIT 14",
      )
    ).rows;
    const breakdown = (
      await db.query(
        "SELECT entity_type,status,count(*)::int AS count FROM onboarding_workflows WHERE entity_type='employee' GROUP BY entity_type,status",
      )
    ).rows;
    return { metrics, feed, trend, breakdown };
  });
}
export async function moduleRecords(a: Actor, module: string) {
  if (a.role === "portal")
    throw new AppError(403, "Organization access required.");
  const queries: Record<string, { roles: string[]; sql: string }> = {
    workflows: {
      roles: ["hr", "it", "finance", "procurement", "reviewer"],
      sql: "SELECT w.*,e.name,e.code FROM onboarding_workflows w JOIN entities e ON e.id=w.entity_id WHERE e.type='employee' ORDER BY w.created_at DESC LIMIT 200",
    },
    assets: {
      roles: ["hr", "it", "reviewer"],
      sql: "SELECT a.*,aa.id AS assignment_id,aa.employee_id,e.name AS employee_name FROM assets a LEFT JOIN asset_assignments aa ON aa.asset_id=a.id AND aa.status<>'released' LEFT JOIN entities e ON e.id=aa.employee_id ORDER BY a.code",
    },
    access: {
      roles: ["hr", "it", "reviewer"],
      sql: "SELECT g.*,app.name AS application,e.name,e.code FROM access_grants g JOIN applications app ON app.id=g.application_id JOIN entities e ON e.id=g.employee_id ORDER BY g.granted_at DESC",
    },
    payroll: {
      roles: ["hr", "finance", "reviewer"],
      sql: "SELECT p.*,e.name,e.code FROM payroll_profiles p JOIN entities e ON e.id=p.employee_id ORDER BY e.name",
    },
    documents: {
      roles: ["hr", "finance", "procurement", "reviewer"],
      sql: "SELECT d.id,d.entity_id,d.kind,d.title,d.filename,d.mime_type,d.version,d.origin,d.status,d.created_at,e.name,e.code,e.type FROM documents d JOIN entities e ON e.id=d.entity_id WHERE e.type='employee' ORDER BY d.created_at DESC LIMIT 200",
    },
    calendar: {
      roles: ["hr", "reviewer"],
      sql: "SELECT c.*,e.name,e.code FROM calendar_events c JOIN entities e ON e.id=c.entity_id WHERE e.type='employee' ORDER BY c.start_time",
    },
    notifications: {
      roles: ["hr", "finance", "procurement", "reviewer"],
      sql: "SELECT n.*,e.name,e.code FROM notifications n JOIN entities e ON e.id=n.entity_id WHERE e.type='employee' ORDER BY n.created_at DESC LIMIT 200",
    },
    audit: {
      roles: ["hr", "it", "finance", "procurement", "reviewer"],
      sql: "SELECT l.*,e.name,e.code FROM audit_logs l LEFT JOIN entities e ON e.id=l.entity_id WHERE e.id IS NULL OR e.type='employee' ORDER BY l.created_at DESC LIMIT 200",
    },
    policies: {
      roles: ["hr", "it", "finance", "procurement", "reviewer"],
      sql: "SELECT * FROM organization_policies WHERE entity_type='employee' ORDER BY name",
    },
  };
  const q = queries[module];
  if (!q) throw new AppError(404, "Module not found.");
  requireRole(a, q.roles);
  return tenant(a, async (db) => (await db.query(q.sql)).rows);
}
export async function pendingDocuments(a: Actor) {
  requireRole(a, ["hr", "finance", "procurement"]);
  return tenant(
    a,
    async (db) =>
      (
        await db.query(
          "SELECT d.id,d.entity_id,d.kind,d.title,d.mime_type,d.created_at,d.status,e.name,e.type FROM documents d JOIN entities e ON e.id=d.entity_id WHERE d.origin='uploaded' AND d.status='awaiting_processing' ORDER BY d.created_at LIMIT 50",
        )
      ).rows,
  );
}
export async function documentContent(a: Actor, id: string) {
  return tenant(a, async (db) => {
    const d = await one(
      db,
      "SELECT d.*,e.type FROM documents d JOIN entities e ON e.id=d.entity_id WHERE d.id=$1",
      [id],
    );
    if (!d) throw new AppError(404, "Document not found.");
    if (a.role === "portal") {
      if (d.entity_id !== a.entityId)
        throw new AppError(403, "This document is outside your portal.");
    } else
      requireRole(
        a,
        d.type === "employee"
          ? ["hr", "reviewer"]
          : ["procurement", "finance", "reviewer"],
      );
    await audit(db, a, "document.downloaded", d.entity_id, {
      document_id: d.id,
    });
    return d;
  });
}
export async function uploadDocument(
  a: Actor,
  entityId: string,
  kind: string,
  file: { name: string; type: string; bytes: Buffer },
) {
  return tenant(a, async (db) => {
    const e = await one(db, "SELECT * FROM entities WHERE id=$1", [entityId]);
    if (!e) throw new AppError(404, "Profile not found.");
    if (a.role === "portal") {
      if (a.entityId !== entityId)
        throw new AppError(403, "Portal scope mismatch.");
    } else
      requireRole(
        a,
        e.type === "employee" ? ["hr"] : ["procurement", "finance"],
      );
    const p = await one(
      db,
      "SELECT configuration FROM organization_policies WHERE id=$1",
      [e.policy_id],
    );
    if (!p!.configuration.required_documents.includes(kind))
      throw new AppError(
        400,
        "Choose a document type required by this profile policy.",
      );
    return storeUpload(db, a, entityId, kind, file);
  });
}
export async function invite(a: Actor, id: string) {
  requireRole(a, ["hr", "procurement"]);
  return tenant(a, async (db) => {
    const e = await one(
      db,
      "SELECT type FROM entities WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!e) throw new AppError(404, "Profile not found.");
    requireRole(a, e.type === "employee" ? ["hr"] : ["procurement"]);
    return createInvitation(db, a, id);
  });
}
export async function recordAction(
  a: Actor,
  entityId: string,
  action: string,
  data: Record<string, unknown>,
) {
  const w = await tenant(a, async (db) => {
    const e = await one(db, "SELECT * FROM entities WHERE id=$1 FOR UPDATE", [
      entityId,
    ]);
    if (!e) throw new AppError(404, "Profile not found.");
    if (a.role === "portal" && a.entityId !== entityId)
      throw new AppError(403, "Portal scope mismatch.");
    if (action === "resolve_conflicts") {
      requireRole(
        a,
        e.type === "employee" ? ["hr"] : ["finance", "procurement"],
      );
      const input = z
        .object({
          evidence_id: z.uuid(),
          reason: z.string().trim().min(12).max(2000),
        })
        .strict()
        .parse(data);
      const evidence = await one(
        db,
        "UPDATE extracted_evidence SET conflicts='[]',notes=notes||E'\nConflict resolved by authorized reviewer: '||$3 WHERE id=$1 AND entity_id=$2 RETURNING id",
        [input.evidence_id, entityId, input.reason],
      );
      if (!evidence) throw new AppError(404, "Evidence record not found.");
      await audit(db, a, "document.conflict_resolved", entityId, {
        evidence_id: input.evidence_id,
        reason: input.reason,
      });
    } else if (action === "accept_document") {
      if (a.role !== "portal")
        throw new AppError(
          403,
          "Agreement acceptance must be recorded through the scoped employee or vendor portal.",
        );
      const input = z
        .object({
          document_id: z.uuid(),
          accepted: z.literal(true),
          name: z.string().trim().min(2).max(150),
        })
        .strict()
        .parse(data);
      const doc = await one(
        db,
        "SELECT * FROM documents WHERE id=$1 AND entity_id=$2 FOR UPDATE",
        [input.document_id, entityId],
      );
      if (!doc || !doc.requires_acceptance)
        throw new AppError(404, "Agreement not found.");
      const latest = await one(
        db,
        "SELECT id FROM documents WHERE entity_id=$1 AND kind=$2 ORDER BY version DESC LIMIT 1",
        [entityId, doc.kind],
      );
      if (latest!.id !== doc.id)
        throw new AppError(
          409,
          "A newer document version requires review. Reload the portal.",
        );
      await db.query(
        "UPDATE documents SET status='accepted',accepted_at=coalesce(accepted_at,now()),accepted_by=coalesce(accepted_by,$2) WHERE id=$1",
        [doc.id, input.name],
      );
      await db.query(
        "UPDATE internal_accounts SET activation_status='active' WHERE employee_id=$1",
        [entityId],
      );
      await audit(db, a, "document.accepted", entityId, {
        document_id: doc.id,
        document_sha256: doc.sha256,
        version: doc.version,
        acceptance_type: "portal_acknowledgement_not_verified_esignature",
      });
    } else if (action === "record_handover") {
      requireRole(a, ["it"]);
      const input = z
        .object({ assignment_id: z.uuid(), confirmation: z.literal(true) })
        .strict()
        .parse(data);
      const aa = await one(
        db,
        "SELECT * FROM asset_assignments WHERE id=$1 AND employee_id=$2 AND status='reserved' FOR UPDATE",
        [input.assignment_id, entityId],
      );
      if (!aa) throw new AppError(409, "No pending reservation found.");
      await db.query(
        "UPDATE asset_assignments SET status='assigned' WHERE id=$1",
        [aa.id],
      );
      await db.query("UPDATE assets SET status='assigned' WHERE id=$1", [
        aa.asset_id,
      ]);
      await audit(db, a, "asset.handover_recorded", entityId, {
        asset_id: aa.asset_id,
      });
    } else if (action === "record_attendance") {
      requireRole(a, ["hr"]);
      const event = await one(
        db,
        "SELECT * FROM calendar_events WHERE entity_id=$1 FOR UPDATE",
        [entityId],
      );
      if (!event) throw new AppError(404, "Orientation event not found.");
      if (+new Date(event.start_time) > Date.now())
        throw new AppError(
          409,
          "Attendance cannot be recorded before the scheduled orientation.",
        );
      await db.query(
        "UPDATE calendar_events SET status='attended' WHERE id=$1",
        [event.id],
      );
      await audit(db, a, "orientation.attendance_recorded", entityId, {
        event_id: event.id,
      });
    } else if (action === "review_vendor") {
      requireRole(a, ["finance", "procurement"]);
      if (e.type !== "vendor")
        throw new AppError(400, "Only vendors support this review.");
      const input = z
        .object({
          kind: z.enum(["bank_review", "tax_review", "commercial_approval"]),
          status: z.enum(["approved", "rejected"]),
          evidence: z.string().trim().min(12).max(2000),
        })
        .strict()
        .parse(data);
      if (input.kind === "bank_review" || input.kind === "commercial_approval")
        requireRole(a, ["finance"]);
      await db.query(
        "INSERT INTO approvals(organization_id,entity_id,kind,status,approved_by,evidence,entity_revision) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(entity_id,kind,entity_revision) DO UPDATE SET status=EXCLUDED.status,approved_by=EXCLUDED.approved_by,evidence=EXCLUDED.evidence,created_at=now()",
        [
          a.orgId,
          entityId,
          input.kind,
          input.status,
          a.userId,
          input.evidence,
          e.revision,
        ],
      );
      await audit(db, a, "vendor.authorized_review", entityId, {
        kind: input.kind,
        status: input.status,
        independent_verification: false,
        revision: e.revision,
      });
    } else throw new AppError(400, "Unsupported action.");
    const workflow = await one(
      db,
      "SELECT id FROM onboarding_workflows WHERE entity_id=$1",
      [entityId],
    );
    await db.query(
      "UPDATE workflow_steps SET status='queued' WHERE workflow_id=$1 AND operation IN ('validate_documents','employment_formalities','activate_vendor')",
      [workflow?.id],
    );
    return workflow;
  });
  return w ? executeWorkflow(a, w.id) : getStatus(a, { entity_id: entityId });
}
export async function updatePolicy(
  a: Actor,
  id: string,
  version: number,
  config: unknown,
) {
  requireRole(a, []);
  const parsed = policyConfig.parse(config);
  return tenant(a, async (db) => {
    const before = await one(
      db,
      "SELECT * FROM organization_policies WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!before) throw new AppError(404, "Policy not found.");
    if (before.version !== version)
      throw new AppError(409, "Policy has changed; reload before saving.");
    if (before.entity_type === "employee") {
      if (!parsed.asset_category || !parsed.department_id || !parsed.manager_id)
        throw new AppError(
          400,
          "Employee policies require an asset category, department and manager.",
        );
      if (
        !(await one(
          db,
          "SELECT id FROM managers WHERE id=$1 AND department_id=$2 AND active=true",
          [parsed.manager_id, parsed.department_id],
        ))
      )
        throw new AppError(
          400,
          "Select an active manager in the approved department.",
        );
      const apps = (
        await db.query(
          "SELECT slug FROM applications WHERE enabled=true AND slug=ANY($1::text[])",
          [parsed.applications],
        )
      ).rows;
      if (apps.length !== parsed.applications.length)
        throw new AppError(
          400,
          "Policy applications must exist and be enabled.",
        );
    }
    const allowedFields =
      before.entity_type === "employee"
        ? [
            "personal_email",
            "phone",
            "joining_date",
            "location",
            "annual_ctc_minor",
          ]
        : [
            "registration_reference",
            "registered_address",
            "contact_person",
            "contact_email",
            "contact_phone",
            "gstin",
            "pan",
            "bank_account_holder",
            "bank_account_reference",
            "ifsc",
            "annual_contract_minor",
          ];
    if (parsed.required_fields.some((f) => !allowedFields.includes(f)))
      throw new AppError(400, "Policy contains an unsupported required field.");
    await db.query(
      "UPDATE organization_policies SET configuration=$2,version=version+1 WHERE id=$1",
      [id, JSON.stringify(parsed)],
    );
    await audit(db, a, "policy.updated", null, {
      policy_id: id,
      previous_version: version,
      new_version: version + 1,
    });
    return {
      id,
      version: version + 1,
      existing_workflows:
        "Existing workflow snapshots remain pinned until an authorized profile reconciliation.",
    };
  });
}
export async function releaseAsset(a: Actor, id: string) {
  requireRole(a, ["it"]);
  return tenant(a, async (db) => {
    // Match execution's entity-before-asset lock order. Recheck after locking in
    // case another transaction released/reassigned the device in the meantime.
    const candidate = await one(
      db,
      "SELECT employee_id FROM asset_assignments WHERE asset_id=$1 AND status<>'released'",
      [id],
    );
    if (candidate)
      await db.query("SELECT id FROM entities WHERE id=$1 FOR UPDATE", [
        candidate.employee_id,
      ]);
    const asset = await one(db, "SELECT * FROM assets WHERE id=$1 FOR UPDATE", [
      id,
    ]);
    if (!asset) throw new AppError(404, "Asset not found.");
    const aa = await one(
      db,
      "SELECT * FROM asset_assignments WHERE asset_id=$1 AND status<>'released' FOR UPDATE",
      [id],
    );
    if ((candidate?.employee_id || null) !== (aa?.employee_id || null))
      throw new AppError(
        409,
        "Asset assignment changed. Refresh inventory before releasing it.",
      );
    if (aa) {
      await db.query(
        "UPDATE asset_assignments SET status='released',released_at=now() WHERE id=$1",
        [aa.id],
      );
      await db.query(
        "UPDATE entities SET revision=revision+1,status='onboarding',updated_at=now() WHERE id=$1",
        [aa.employee_id],
      );
      const w = await one(
        db,
        "SELECT id FROM onboarding_workflows WHERE entity_id=$1",
        [aa.employee_id],
      );
      if (w) {
        await db.query(
          "UPDATE workflow_steps SET status='queued',attempt_count=0,completed_at=NULL,error_message=NULL WHERE workflow_id=$1 AND operation IN ('reserve_asset','generate_documents','employment_formalities','welcome_notification')",
          [w.id],
        );
        await db.query(
          "UPDATE onboarding_workflows SET revision=revision+1,status='partially_completed',setup_status='partially_completed',progress=(SELECT round(100.0*count(*) FILTER(WHERE status IN ('completed','not_applicable','skipped'))/nullif(count(*),0)) FROM workflow_steps WHERE workflow_id=$1),completed_at=NULL WHERE id=$1",
          [w.id],
        );
      }
    }
    await db.query("UPDATE assets SET status='available' WHERE id=$1", [id]);
    await audit(db, a, "asset.released", aa?.employee_id || null, {
      asset_id: id,
    });
    return { released: true };
  });
}
export async function internalApplication(a: Actor, slug: string) {
  if (a.role !== "portal" || !a.entityId)
    throw new AppError(
      403,
      "Open internal workspaces from an employee portal.",
    );
  return tenant(a, async (db) => {
    const grant = await one(
      db,
      "SELECT app.name,g.permission_role FROM access_grants g JOIN applications app ON app.id=g.application_id WHERE g.employee_id=$1 AND g.status='active' AND app.enabled=true AND app.slug=$2",
      [a.entityId, slug],
    );
    if (!grant)
      throw new AppError(
        403,
        "No active permission for this internal workspace.",
      );
    const resources: Record<string, string[]> = {
      employee_portal: [
        "Use your portal to review onboarding information and submit required documents.",
      ],
      engineering: [
        "Engineering orientation: secure development, code review and incident reporting.",
        "All source code requires peer review before release.",
      ],
      documentation: [
        "Employee handbook: working hours 09:00–18:00 IST.",
        "Information security: use multifactor authentication and report suspected incidents.",
      ],
      hr: [
        "HR workspace: contact the organization for employment information corrections.",
      ],
      finance: [
        "Finance workspace: never share payment credentials or authorize a transaction through onboarding.",
      ],
      procurement: [
        "Procurement workspace: vendor selection and payment approvals remain distinct.",
      ],
    };
    await audit(db, a, "internal_application.opened", a.entityId!, { slug });
    return {
      application: grant.name,
      permission: grant.permission_role,
      resources: resources[slug] || [],
    };
  });
}
