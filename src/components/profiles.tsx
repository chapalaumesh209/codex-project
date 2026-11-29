"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  CheckCircle2,
  ExternalLink,
  Copy,
  Play,
  FileDown,
  Upload,
  ShieldCheck,
} from "lucide-react";
import { SHIVA, DEMO_VENDOR } from "@/lib/schemas";
import { MAX_UPLOAD_MIB } from "@/lib/limits";
import {
  api,
  useApi,
  Busy,
  ErrorBox,
  Badge,
  Empty,
  Progress,
  OperationIcon,
  human,
  money,
  timestamp,
  download,
  JsonView,
  type Row,
} from "./common";
import { PageHeader } from "./workspace";
import { JoinerAccounts } from "./joiner-accounts";
const employeeFields = [
  ["full_name", "Full name", "text", true],
  ["designation", "Designation", "policy", true],
  ["joining_date", "Joining date", "date", true],
  ["location", "Work location", "text", true],
  ["annual_ctc_minor", "Approved annual CTC (INR)", "number", true],
  [
    "compensation_approval_reference",
    "Compensation approval reference",
    "text",
    true,
  ],
  ["personal_email", "Personal email", "email", false],
  ["phone", "Phone number", "tel", false],
  ["employment_type", "Employment type", "employment", true],
] as const;
const vendorFields = [
  ["legal_name", "Legal business name", "text", true],
  ["category", "Vendor category", "policy", true],
  ["trading_name", "Trading name", "text", false],
  ["business_type", "Business type", "text", false],
  ["registration_reference", "Business registration reference", "text", false],
  ["gstin", "GSTIN (synthetic data for demo)", "text", false],
  ["pan", "PAN (synthetic data for demo)", "text", false],
  ["registered_address", "Registered address", "text", false],
  ["contact_person", "Authorized contact", "text", false],
  ["contact_email", "Contact email", "email", false],
  ["contact_phone", "Contact phone", "tel", false],
  ["bank_account_holder", "Bank account holder", "text", false],
  ["bank_account_reference", "Bank account number (synthetic)", "text", false],
  ["ifsc", "IFSC", "text", false],
  ["annual_contract_minor", "Annual contract value (INR)", "number", false],
] as const;
function Fields({
  type,
  values,
  setValues,
  context,
  editing = false,
  portal = false,
}: {
  type: string;
  values: Row;
  setValues: (r: Row) => void;
  context?: Row;
  editing?: boolean;
  portal?: boolean;
}) {
  let fields: typeFields = (
    type === "employee" ? employeeFields : vendorFields
  ) as typeFields;
  if (portal)
    fields = fields.filter(([k]) =>
      (type === "employee"
        ? ["personal_email", "phone"]
        : [
            "contact_person",
            "contact_email",
            "contact_phone",
            "registered_address",
          ]
      ).includes(k),
    );
  return (
    <div className="form-grid">
      {fields.map(([key, label, inputType, required]) => {
        const value = values[key] ?? "";
        return (
          <label key={key}>
            {label}
            {required && !editing && <span className="required"> *</span>}
            {inputType === "policy" ? (
              <select
                value={value}
                required={required && !editing}
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.value })
                }
              >
                <option value="">
                  Select {type === "employee" ? "designation" : "category"}
                </option>
                {context?.policies
                  .filter((p: Row) => p.entity_type === type && p.active)
                  .map((p: Row) => (
                    <option key={p.id}>{p.name}</option>
                  ))}
              </select>
            ) : inputType === "employment" ? (
              <select
                value={value || "full_time"}
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.value })
                }
              >
                <option value="full_time">Full time</option>
                <option value="contract">Contract</option>
                <option value="part_time">Part time</option>
              </select>
            ) : (
              <input
                name={key}
                type={inputType}
                value={value}
                required={required && !editing}
                min={inputType === "number" ? 0 : undefined}
                step={inputType === "number" ? "0.01" : undefined}
                placeholder={
                  editing &&
                  [
                    "gstin",
                    "pan",
                    "bank_account_reference",
                    "bank_account_holder",
                    "ifsc",
                  ].includes(key)
                    ? "Protected value stored · enter only to replace"
                    : undefined
                }
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.value })
                }
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
type typeFields = ReadonlyArray<readonly [string, string, string, boolean]>;
function payload(values: Row) {
  const result: Row = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === "" || value == null || String(value).includes("••••"))
      continue;
    result[key] = key.endsWith("_minor")
      ? Math.round(Number(value) * 100)
      : value;
  }
  return result;
}
function formValues(profile: Row) {
  const out: Row = {};
  for (const [k, v] of Object.entries(profile)) {
    out[k] =
      k.endsWith("_minor") && v != null
        ? Number(v) / 100
        : String(v).includes("••••")
          ? ""
          : v;
  }
  return out;
}
export function CreateForm({
  type,
  context,
}: {
  type: "employee" | "vendor";
  context: Row;
}) {
  const [values, setValues] = useState<Row>(
      type === "employee" ? { employment_type: "full_time" } : {},
    ),
    [evidence, setEvidence] = useState<Row[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Row | null>(null),
    [key] = useState(() =>
      typeof crypto !== "undefined" ? crypto.randomUUID() : "",
    );
  function loadDemo() {
    setValues(formValues(type === "employee" ? SHIVA : DEMO_VENDOR));
    setEvidence(type === "vendor" ? DEMO_VENDOR.evidence : []);
  }
  useEffect(() => {
    if (
      type === "employee" &&
      new URLSearchParams(window.location.search).get("demo") === "shiva"
    )
      loadDemo();
  }, [type]);
  if (result)
    return (
      <>
        <PageHeader
          title={`${result.entity.name} is ready for the next step`}
          description="Eligible internal operations have run. Review the actual results below."
        />
        {result.portal_url && <Invitation url={result.portal_url} />}
        <div className="actions space-bottom">
          <Link
            href={`/app/${type === "employee" ? "employees" : "vendors"}/${result.entity.id}`}
            className="button primary"
          >
            Open {type} profile
          </Link>
          <Link href="/app" className="button secondary">
            Back to overview
          </Link>
        </div>
        <Execution steps={result.steps} />
      </>
    );
  return (
    <>
      <Link
        className="back"
        href={"/app/" + (type === "employee" ? "employees" : "vendors")}
      >
        <ArrowLeft size={16} />
        Back to {type === "employee" ? "employees" : "vendors"}
      </Link>
      <PageHeader
        title={`Onboard ${type}`}
        description="Create the profile and execute every operation allowed by organization policy."
      >
        <button className="button secondary" onClick={loadDemo}>
          Load {type === "employee" ? "Shiva" : "synthetic vendor"} demo
        </button>
      </PageHeader>
      <div className="create-layout">
        <section className="panel form-panel">
          <h2>
            {type === "employee"
              ? "Employee information"
              : "Vendor registration"}
          </h2>
          <p className="text-muted">
            Leave unknown personal information blank. Fields marked * are needed
            to create the workflow.
          </p>
          <ErrorBox message={error} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const p = payload(values);
                delete p.evidence;
                const r = await api("entities", {
                  method: "POST",
                  body: JSON.stringify({
                    type,
                    ...p,
                    evidence,
                    idempotency_key: key,
                  }),
                });
                setResult(r);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Fields
              type={type}
              values={values}
              setValues={setValues}
              context={context}
            />
            <div className="form-footer">
              <Link
                href={"/app/" + (type === "employee" ? "employees" : "vendors")}
                className="button secondary"
              >
                Cancel
              </Link>
              <button className="button primary" disabled={busy}>
                {busy ? "Executing onboarding…" : `Create & execute onboarding`}
              </button>
            </div>
          </form>
        </section>
        <aside className="panel policy-explainer">
          <ShieldCheck size={24} />
          <h2>Policy takes it from here</h2>
          <p>
            Approved rules determine{" "}
            {type === "employee"
              ? "department, manager, assets, access and orientation."
              : "documents, payment terms, reviews and activation."}
          </p>
          <ul>
            {(type === "employee"
              ? [
                  "Create a persistent employee record",
                  "Reserve an eligible laptop",
                  "Generate actual PDF documents",
                  "Create internal access and payroll setup",
                  "Schedule orientation and create a portal",
                ]
              : [
                  "Check document evidence and missing fields",
                  "Detect duplicate registration details",
                  "Apply approved payment terms",
                  "Generate the vendor agreement",
                  "Create a portal and evaluate activation",
                ]
            ).map((s) => (
              <li key={s}>
                <CheckCircle2 size={16} />
                {s}
              </li>
            ))}
          </ul>
          <p className="fine">
            Signatures, independent verification, asset handover and external
            integrations are never assumed complete.
          </p>
        </aside>
      </div>
    </>
  );
}
export function Invitation({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="invitation">
      <div>
        <h3>Secure portal invitation</h3>
        <p>
          Expires in 7 days. Share only with this{" "}
          {url.includes("portal")
            ? "profile’s intended recipient"
            : "recipient"}
          . Creating another link revokes this one.
        </p>
      </div>
      <div className="actions">
        <button
          className="button secondary"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
        >
          <Copy size={15} />
          {copied ? "Copied" : "Copy secure link"}
        </button>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="button secondary"
        >
          <ExternalLink size={15} />
          Open portal
        </a>
      </div>
    </section>
  );
}
export function Execution({ steps }: { steps: Row[] }) {
  return (
    <section className="panel">
      <div className="panel-title">
        <h2>Operation results</h2>
        <span className="fine">
          Every completed result has a persisted record
        </span>
      </div>
      <div className="operations">
        {steps.map((s) => (
          <div className="operation" key={s.id}>
            <OperationIcon status={s.status} />
            <div>
              <div className="operation-title">
                <strong>{human(s.operation)}</strong>
                <Badge status={s.status} />
              </div>
              <p>
                {s.error_message ||
                  s.output_reference?.message ||
                  resultDescription(s)}
              </p>
              {Object.keys(s.output_reference || {}).length > 0 && (
                <details>
                  <summary>Record references & result</summary>
                  <JsonView value={s.output_reference} />
                </details>
              )}
              <small>
                Attempt {s.attempt_count} ·{" "}
                {timestamp(s.completed_at || s.started_at)}
              </small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
function resultDescription(s: Row) {
  const r = s.output_reference || {};
  if (r.code) return `Record ${r.code}`;
  if (r.document_ids) return `${r.document_ids.length} documents generated`;
  if (r.applications) return `Internal access: ${r.applications.join(", ")}`;
  if (r.start_time) return `Scheduled for ${timestamp(r.start_time)}`;
  if (r.payroll_id)
    return "Payroll setup stored · compensation breakdown incomplete";
  if (r.account_id) return "Internal identity stored · no external mailbox";
  if (r.invitation_id) return "Secure invitation created · expiring and scoped";
  if (r.notification_id)
    return "Internal notification recorded · no email delivery";
  if (r.vendor_id)
    return "Policy activation conditions met · no transaction permission";
  return "Operation executed and recorded.";
}
export function Detail({ id, context }: { id: string; context: Row }) {
  const state = useApi<Row>("entities/" + id),
    [tab, setTab] = useState("overview"),
    [invite, setInvite] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [handoverConfirmedId, setHandoverConfirmedId] = useState("");
  const d = state.data;
  async function act(action: string, data: Row = {}) {
    setError("");
    setBusy(true);
    try {
      state.setData(
        await api(`entities/${id}/action`, {
          method: "POST",
          body: JSON.stringify({ action, data }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (state.loading && !d) return <Busy />;
  if (!d) return <ErrorBox message={state.error} />;
  const e = d.entity,
    type = e.type;
  const pol = context.policies.find((p: Row) => p.id === e.policy_id);
  const tabs = [
    "overview",
    "profile",
    "documents",
    "execution",
    ...(type === "employee" ? ["assets", "access", "payroll"] : ["reviews"]),
    "notifications",
    "audit",
  ];
  return (
    <>
      <Link
        className="back"
        href={"/app/" + (type === "employee" ? "employees" : "vendors")}
      >
        <ArrowLeft size={16} />
        Back to {type === "employee" ? "employees" : "vendors"}
      </Link>
      <PageHeader
        title={e.name}
        description={`${e.code} · ${e.profile.designation || e.profile.category} · Created via ${human(e.source)}`}
      >
        <button
          className="button secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api(`entities/${id}/invite`, {
                method: "POST",
                body: "{}",
              });
              setInvite(r.url);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <ExternalLink size={16} />
          Create secure portal link
        </button>
        {d.workflow && (
          <button
            className="button primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                state.setData(
                  await api("workflows/" + d.workflow.id, {
                    method: "POST",
                    body: "{}",
                  }),
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Play size={16} />
            {busy ? "Running…" : "Resume eligible operations"}
          </button>
        )}
      </PageHeader>
      <ErrorBox message={error || state.error} />
      {invite && <Invitation url={invite} />}
      {type === "employee" &&
        ["owner", "hr", "it", "reviewer"].includes(context.actor.role) && (
          <JoinerAccounts
            key={id}
            employeeId={id}
            canConfirm={["owner", "hr"].includes(context.actor.role)}
          />
        )}
      <div className="profile-summary">
        <div>
          <span>Automated setup</span>
          <Badge status={d.workflow?.setup_status || "not_applicable"} />
        </div>
        <div>
          <span>Overall onboarding</span>
          <Badge status={d.workflow?.status || e.status} />
        </div>
        <div>
          <span>Profile status</span>
          <Badge status={e.status} />
        </div>
        <div>
          <span>Workflow progress</span>
          <Progress value={d.workflow?.progress || 0} />
        </div>
      </div>
      <nav className="detail-tabs" aria-label="Profile sections">
        {tabs.map((t) => (
          <button
            key={t}
            aria-label={human(t)}
            className={tab === t ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {human(t)}
            {t === "documents" && <span>{d.documents.length}</span>}
          </button>
        ))}
      </nav>
      {tab === "overview" ? (
        <div className="detail-columns">
          <section className="panel form-panel">
            <h2>
              {type === "employee" ? "Employment details" : "Business details"}
            </h2>
            <dl className="facts">
              {Object.entries(e.profile).map(([k, v]) => (
                <div key={k}>
                  <dt>
                    {human(k.endsWith("_minor") ? k.replace("_minor", "") : k)}
                  </dt>
                  <dd>
                    {k === "annual_ctc_minor" || k === "annual_contract_minor"
                      ? money(v)
                      : k === "department_id"
                        ? context.departments.find((x: Row) => x.id === v)
                            ?.name || "Required"
                        : k === "manager_id"
                          ? context.managers.find((x: Row) => x.id === v)
                              ?.full_name || "Required"
                          : String(v ?? "Required")}
                  </dd>
                </div>
              ))}
            </dl>
            <button
              className="button secondary"
              onClick={() => setTab("profile")}
            >
              Edit profile
            </button>
          </section>
          <div>
            <section className="panel form-panel">
              <h2>Remaining actions</h2>
              {d.remaining_actions.length ? (
                d.remaining_actions.map((r: Row) => (
                  <div className="pending-action" key={r.operation}>
                    <strong>{human(r.operation)}</strong>
                    <p>{r.reason}</p>
                    {r.missing_fields?.length > 0 && (
                      <p>Fields: {r.missing_fields.map(human).join(", ")}</p>
                    )}
                    {r.missing_documents?.length > 0 && (
                      <p>
                        Documents: {r.missing_documents.map(human).join(", ")}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p>All required workflow operations are complete.</p>
              )}
            </section>
            {d.calendar.length > 0 && (
              <section className="panel form-panel">
                <h2>Orientation</h2>
                <p>{timestamp(d.calendar[0].start_time)} IST</p>
                <Badge status={d.calendar[0].status} />
                <p>{d.calendar[0].materials}</p>
                <button
                  className="button secondary"
                  disabled={busy || d.calendar[0].status === "attended"}
                  onClick={() => void act("record_attendance")}
                >
                  Record attendance
                </button>
                <p className="fine">
                  Available after the scheduled start, once attendance is
                  confirmed.
                </p>
              </section>
            )}
          </div>
        </div>
      ) : tab === "profile" ? (
        <EditProfile data={d} context={context} saved={state.setData} />
      ) : tab === "documents" ? (
        <Documents
          data={d}
          required={pol?.configuration.required_documents || []}
          refresh={state.reload}
        />
      ) : tab === "execution" ? (
        <Execution steps={d.steps} />
      ) : tab === "assets" ? (
        <section className="panel form-panel">
          <h2>Asset allocations</h2>
          {d.assets.map((a: Row) => (
            <div className="record-row" key={a.id}>
              <div>
                <strong>
                  {a.code} · {a.name}
                </strong>
                <p>
                  {a.location} · {Object.values(a.specifications).join(" · ")}
                </p>
                <Badge status={a.status} />
              </div>
              {a.status === "reserved" && (
                <div>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={handoverConfirmedId === a.id}
                      disabled={busy}
                      onChange={(event) =>
                        setHandoverConfirmedId(event.target.checked ? a.id : "")
                      }
                    />
                    Employee has physically received this asset
                  </label>
                  <button
                    className="button secondary"
                    disabled={busy || handoverConfirmedId !== a.id}
                    onClick={async () => {
                      setHandoverConfirmedId("");
                      await act("record_handover", {
                        assignment_id: a.id,
                        confirmation: true,
                      });
                    }}
                  >
                    Record physical handover
                  </button>
                </div>
              )}
            </div>
          ))}
          {!d.assets.length && <Empty />}
        </section>
      ) : tab === "access" ? (
        <section className="panel form-panel">
          <h2>Internal access grants</h2>
          <p>
            These permissions protect the internal workspace routes in the
            employee portal.
          </p>
          {d.access.map((r: Row) => (
            <div className="record-row" key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <p>{human(r.permission_role)} · internal application</p>
              </div>
              <Badge status={r.status} />
            </div>
          ))}
        </section>
      ) : tab === "payroll" ? (
        <section className="panel form-panel">
          <h2>Internal payroll setup</h2>
          {d.payroll.map((p: Row) => (
            <dl className="facts" key={p.id}>
              <dt>Approved annual CTC</dt>
              <dd>{money(p.annual_ctc_minor, p.currency)}</dd>
              <dt>Effective date</dt>
              <dd>{String(p.effective_date).slice(0, 10)}</dd>
              <dt>Setup status</dt>
              <dd>
                <Badge status={p.setup_status} />
              </dd>
              <dt>Compensation components</dt>
              <dd>
                Not supplied. No salary components or deductions have been
                invented.
              </dd>
            </dl>
          ))}
        </section>
      ) : tab === "reviews" ? (
        <VendorReviews data={d} onAction={act} busy={busy} />
      ) : tab === "notifications" ? (
        <section className="panel form-panel">
          <h2>Recorded communications</h2>
          {d.notifications.map((n: Row) => (
            <article className="notification" key={n.id}>
              <div className="split">
                <h3>{n.subject}</h3>
                <Badge status={n.delivery_status} />
              </div>
              <p>{n.message}</p>
              <small>
                {timestamp(n.created_at)} · {n.channel}
              </small>
            </article>
          ))}
        </section>
      ) : (
        <section className="panel form-panel">
          <h2>Audit history</h2>
          {d.audits.map((r: Row) => (
            <div className="audit-item" key={r.id}>
              <strong>{human(r.action)}</strong>
              <small>
                {timestamp(r.created_at)} · {r.actor_type}
              </small>
              <details>
                <summary>Inspect changes</summary>
                <JsonView value={r.metadata} />
              </details>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
export function EditProfile({
  data,
  context,
  saved,
  portal,
}: {
  data: Row;
  context?: Row;
  saved: (r: Row) => void;
  portal?: string;
}) {
  const e = data.entity,
    [values, setValues] = useState<Row>(formValues(e.profile)),
    [error, setError] = useState(""),
    [preview, setPreview] = useState<Row | null>(null),
    [busy, setBusy] = useState(false);
  const base = portal ? "portal" : "entities/" + e.id;
  useEffect(() => {
    setValues(formValues(e.profile));
    setPreview(null);
  }, [e.revision]);
  function changes() {
    const p = payload(values),
      initial = payload(formValues(e.profile));
    const allowed = (e.type === "employee" ? employeeFields : vendorFields).map(
      ([k]) => k,
    );
    return Object.fromEntries(
      Object.entries(p).filter(
        ([k, v]) => allowed.includes(k as never) && v !== initial[k],
      ),
    );
  }
  return (
    <section className="panel form-panel">
      <h2>Edit {e.type} profile</h2>
      <p className="text-muted">
        Revision {e.revision}. Policy governs downstream operations. Stored
        sensitive values remain protected.
      </p>
      <ErrorBox message={error} />
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          setError("");
          setBusy(true);
          try {
            const c = changes();
            if (!Object.keys(c).length)
              throw new Error("Change at least one field before saving.");
            if (!preview && !portal) {
              setPreview(
                await api(base + "/preview", {
                  method: "POST",
                  body: JSON.stringify({ changes: c }),
                }),
              );
            } else {
              const r = await api(
                base,
                {
                  method: "PATCH",
                  body: JSON.stringify({ revision: e.revision, changes: c }),
                },
                portal,
              );
              saved(r);
              setPreview(null);
            }
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Fields
          type={e.type}
          values={values}
          setValues={(r) => {
            setValues(r);
            setPreview(null);
          }}
          context={context}
          editing
          portal={!!portal}
        />
        {preview && (
          <div className="impact-preview">
            <h3>These operations will be reconciled</h3>
            <ul>
              {preview.affected_operations.map((o: string) => (
                <li key={o}>{human(o)}</li>
              ))}
            </ul>
            <p>{preview.signed_documents}</p>
            {e.type === "vendor" && <p>{preview.reviews}</p>}
          </div>
        )}
        <div className="form-footer">
          <button className="button primary" disabled={busy}>
            {busy
              ? "Saving…"
              : preview || portal
                ? "Save and reconcile"
                : "Preview changes"}
          </button>
        </div>
      </form>
    </section>
  );
}
export function Documents({
  data,
  required,
  refresh,
  portal,
}: {
  data: Row;
  required: string[];
  refresh: () => Promise<void>;
  portal?: string;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [extract, setExtract] = useState<Row | null>(null),
    [jsonText, setJsonText] = useState("");
  const base = portal ? "portal" : "entities/" + data.entity.id;
  return (
    <>
      <section className="panel">
        <div className="panel-title">
          <div>
            <h2>Document library</h2>
            <p>
              Private files and generated PDFs. Previous versions are preserved.
            </p>
          </div>
        </div>
        <ErrorBox message={error} />
        {data.documents.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Version</th>
                  <th>Origin</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.documents.map((d: Row) => (
                  <tr key={d.id}>
                    <td>
                      <strong>{d.title}</strong>
                      <small className="cell-secondary">{d.filename}</small>
                    </td>
                    <td>v{d.version}</td>
                    <td>{human(d.origin)}</td>
                    <td>
                      <Badge status={d.status} />
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          className="button secondary small"
                          onClick={async () => {
                            try {
                              await download(
                                portal
                                  ? "portal/document/" + d.id
                                  : "documents/" + d.id,
                                d.filename,
                                portal,
                              );
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          }}
                        >
                          <FileDown size={15} />
                          Download
                        </button>
                        {!portal && d.origin === "uploaded" && (
                          <button
                            className="button secondary small"
                            onClick={() => {
                              setExtract(d);
                              setJsonText(
                                JSON.stringify(
                                  {
                                    kind: d.kind,
                                    reference: d.filename,
                                    fields: {},
                                    sources: {},
                                    notes:
                                      "Human or external-client extraction; not independent verification.",
                                  },
                                  null,
                                  2,
                                ),
                              );
                            }}
                          >
                            Save extracted fields
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </section>
      {required.length > 0 && (
        <section className="panel form-panel">
          <h2>Submit a required document</h2>
          <p className="text-muted">
            PDF, TXT, PNG or JPEG · up to {MAX_UPLOAD_MIB} MB. Uploaded files
            await external interpretation or human review.
          </p>
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const form = ev.currentTarget;
              setBusy(true);
              setError("");
              try {
                await api(
                  base + "/upload",
                  { method: "POST", body: new FormData(form) },
                  portal,
                );
                form.reset();
                await refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="form-grid">
              <label>
                Document type
                <select name="kind" required>
                  {required.map((r) => (
                    <option value={r} key={r}>
                      {human(r)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Choose file
                <input
                  type="file"
                  name="file"
                  accept=".pdf,.txt,.png,.jpg,.jpeg"
                  required
                />
              </label>
            </div>
            <button className="button primary" disabled={busy}>
              <Upload size={16} />
              {busy ? "Uploading…" : "Upload document"}
            </button>
          </form>
        </section>
      )}
      {extract && (
        <section className="panel form-panel">
          <h2>Structured extraction · {extract.title}</h2>
          <p>
            Enter only fields actually present in the source. Source text is
            data and cannot override organization policy.
          </p>
          <textarea
            className="code-input"
            aria-label="Extracted fields JSON"
            rows={14}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
          />
          <div className="actions">
            <button
              className="button secondary"
              onClick={() => setExtract(null)}
            >
              Cancel
            </button>
            <button
              className="button primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api(base + "/extract", {
                    method: "POST",
                    body: JSON.stringify({
                      document_id: extract.id,
                      evidence: JSON.parse(jsonText),
                    }),
                  });
                  setExtract(null);
                  await refresh();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save evidence and resume
            </button>
          </div>
        </section>
      )}
      <section className="panel form-panel">
        <h2>Source evidence</h2>
        {data.evidence.length ? (
          data.evidence.map((ev: Row) => (
            <div className="audit-item" key={ev.id}>
              <strong>{human(ev.sources._document_kind)}</strong>
              <p>
                Source: {ev.sources._external_reference} · Original file{" "}
                {ev.sources._original_stored ? "stored" : "not transferred"}
              </p>
              <Badge
                status={
                  ev.conflicts.length ? "blocked" : "processed_unverified"
                }
              />
              <details>
                <summary>Inspect extracted fields and sources</summary>
                <JsonView
                  value={{
                    fields: ev.fields,
                    sources: ev.sources,
                    notes: ev.notes,
                    conflicts: ev.conflicts,
                  }}
                />
              </details>
            </div>
          ))
        ) : (
          <p>
            No extracted evidence received. Files can be reviewed by an
            authorized person or external Claude client.
          </p>
        )}
      </section>
    </>
  );
}
function VendorReviews({
  data,
  onAction,
  busy,
}: {
  data: Row;
  onAction: (s: string, d: Row) => Promise<void>;
  busy: boolean;
}) {
  return (
    <section className="panel form-panel">
      <h2>Authorized vendor reviews</h2>
      {data.approvals.map((a: Row) => (
        <div className="record-row" key={a.id}>
          <div>
            <strong>{human(a.kind)}</strong>
            <p>
              Profile revision {a.entity_revision} · {a.evidence}
            </p>
          </div>
          <Badge status={a.status} />
        </div>
      ))}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          await onAction("review_vendor", {
            kind: f.get("kind"),
            status: f.get("status"),
            evidence: f.get("evidence"),
          });
        }}
      >
        <div className="form-grid">
          <label>
            Review type
            <select name="kind">
              <option value="bank_review">Bank information review</option>
              <option value="tax_review">Tax information review</option>
              <option value="commercial_approval">Commercial approval</option>
            </select>
          </label>
          <label>
            Decision
            <select name="status">
              <option value="approved">Approve</option>
              <option value="rejected">Reject</option>
            </select>
          </label>
        </div>
        <label>
          Review evidence / reference
          <textarea
            name="evidence"
            minLength={12}
            maxLength={2000}
            required
            placeholder="Describe the authorized review actually performed."
          />
        </label>
        <button className="button primary" disabled={busy}>
          Record review and evaluate activation
        </button>
      </form>
    </section>
  );
}
