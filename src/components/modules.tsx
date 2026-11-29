"use client";
import { useState } from "react";
import Link from "next/link";
import { FileDown, Plus, ShieldCheck } from "lucide-react";
import {
  api,
  useApi,
  Busy,
  ErrorBox,
  Badge,
  Empty,
  human,
  money,
  timestamp,
  download,
  JsonView,
  Refresh,
  type Row,
} from "./common";
import { PageHeader } from "./workspace";
export function ModulePage({
  module,
  title,
}: {
  module: string;
  title: string;
}) {
  const state = useApi<Row[]>("modules/" + module),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [releaseConfirmedId, setReleaseConfirmedId] = useState("");
  const rows = (state.data || []).filter((r) =>
    JSON.stringify(r).toLowerCase().includes(search.toLowerCase()),
  );
  const descriptions: Record<string, string> = {
    workflows:
      "Persisted execution state, dependencies and actual operation results.",
    documents: "Generated PDFs and private submissions for employees.",
    assets:
      "Inventory availability, current reservations and physical allocations.",
    access: "Enforced permissions for OnboardFlow internal applications.",
    payroll: "Approved compensation and internal setup. No disbursement.",
    calendar:
      "Internal orientation schedules. All times shown in India Standard Time.",
    notifications: "Internal communications and their actual delivery state.",
    audit: "Organization-scoped changes and execution history.",
  };
  const columns: Record<string, string[]> = {
    workflows: [
      "Profile",
      "Type",
      "Setup",
      "Overall status",
      "Progress",
      "Action",
    ],
    documents: ["Document", "Profile", "Version", "Status", "Action"],
    assets: ["Asset", "Category / location", "Employee", "Status", "Action"],
    access: ["Employee", "Application", "Permission", "Status", "Action"],
    payroll: ["Employee", "Annual CTC", "Effective date", "Status"],
    calendar: ["Event", "Starts (IST)", "Ends (IST)", "Status", "Action"],
    notifications: ["Message", "Recipient", "Channel", "Status", "Action"],
    audit: ["Action", "Profile", "Actor / source", "Time", "Changes"],
  };
  async function action(path: string, method = "POST", body: Row = {}) {
    setError("");
    try {
      await api(path, { method, body: JSON.stringify(body) });
      await state.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const link = (r: Row) =>
    `/app/${r.entity_type === "vendor" || r.type === "vendor" ? "vendors" : "employees"}/${r.entity_id || r.employee_id}`;
  function cells(r: Row) {
    switch (module) {
      case "workflows":
        return (
          <>
            <td>
              <Link className="text-link" href={link(r)}>
                <strong>{r.name}</strong>
              </Link>
              <small className="cell-secondary">{r.code}</small>
            </td>
            <td>{human(r.entity_type)}</td>
            <td>
              <Badge status={r.setup_status} />
            </td>
            <td>
              <Badge status={r.status} />
            </td>
            <td>{r.progress}%</td>
            <td>
              <button
                className="button secondary small"
                onClick={() => void action("workflows/" + r.id)}
              >
                Resume
              </button>
            </td>
          </>
        );
      case "documents":
        return (
          <>
            <td>
              <strong>{r.title}</strong>
              <small className="cell-secondary">{r.filename}</small>
            </td>
            <td>
              <Link className="text-link" href={link(r)}>
                {r.name}
              </Link>
            </td>
            <td>v{r.version}</td>
            <td>
              <Badge status={r.status} />
            </td>
            <td>
              <button
                className="button secondary small"
                onClick={async () => {
                  try {
                    await download("documents/" + r.id, r.filename);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                <FileDown size={14} />
                Download
              </button>
            </td>
          </>
        );
      case "assets":
        return (
          <>
            <td>
              <strong>
                {r.code} · {r.name}
              </strong>
              <small className="cell-secondary">{r.serial_number}</small>
              <details>
                <summary>Specifications</summary>
                <JsonView value={r.specifications} />
              </details>
            </td>
            <td>
              {human(r.category)}
              <small className="cell-secondary">
                {r.location} · {human(r.condition)}
              </small>
            </td>
            <td>
              {r.employee_id ? (
                <Link className="text-link" href={link(r)}>
                  {r.employee_name}
                </Link>
              ) : (
                "Unallocated"
              )}
            </td>
            <td>
              <Badge status={r.status} />
            </td>
            <td>
              {["reserved", "assigned"].includes(r.status) && (
                <div>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={releaseConfirmedId === r.id}
                      onChange={(event) =>
                        setReleaseConfirmedId(event.target.checked ? r.id : "")
                      }
                    />
                    {r.status === "assigned"
                      ? "Physical return confirmed"
                      : "Release reservation"}
                  </label>
                  <button
                    className="button secondary small"
                    disabled={releaseConfirmedId !== r.id}
                    onClick={async () => {
                      setReleaseConfirmedId("");
                      await action("assets/" + r.id + "/release");
                    }}
                  >
                    Release asset
                  </button>
                </div>
              )}
            </td>
          </>
        );
      case "access":
        return (
          <>
            <td>
              <Link className="text-link" href={link(r)}>
                {r.name}
              </Link>
              <small className="cell-secondary">{r.code}</small>
            </td>
            <td>{r.application}</td>
            <td>{human(r.permission_role)}</td>
            <td>
              <Badge status={r.status} />
            </td>
            <td>
              {r.status === "active" && (
                <button
                  className="button secondary small"
                  onClick={() =>
                    void action("access/" + r.id, "PATCH", {
                      status: "revoked",
                    })
                  }
                >
                  Revoke
                </button>
              )}
            </td>
          </>
        );
      case "payroll":
        return (
          <>
            <td>
              <Link className="text-link" href={link(r)}>
                {r.name}
              </Link>
              <small className="cell-secondary">{r.code}</small>
            </td>
            <td>{money(r.annual_ctc_minor, r.currency)}</td>
            <td>{String(r.effective_date).slice(0, 10)}</td>
            <td>
              <Badge status={r.setup_status} />
            </td>
          </>
        );
      case "calendar":
        return (
          <>
            <td>
              <strong>{r.title}</strong>
              <small className="cell-secondary">
                {r.code} · {r.resource}
              </small>
            </td>
            <td>{timestamp(r.start_time)}</td>
            <td>{timestamp(r.end_time)}</td>
            <td>
              <Badge status={r.status} />
            </td>
            <td>
              <Link className="text-link" href={link(r)}>
                Open profile
              </Link>
            </td>
          </>
        );
      case "notifications":
        return (
          <>
            <td className="message-cell">
              <strong>{r.subject}</strong>
              <p>{r.message}</p>
              <small>{timestamp(r.created_at)}</small>
            </td>
            <td>{r.name}</td>
            <td>{r.channel}</td>
            <td>
              <Badge status={r.delivery_status} />
              <small className="cell-secondary">
                {r.read_at ? "Read" : "Unread"}
              </small>
            </td>
            <td>
              {!r.read_at && (
                <button
                  className="button secondary small"
                  onClick={() => void action("notifications/" + r.id, "PATCH")}
                >
                  Mark read
                </button>
              )}
            </td>
          </>
        );
      case "audit":
        return (
          <>
            <td>
              <strong>{human(r.action)}</strong>
            </td>
            <td>
              {r.name || "Organization"}
              <small className="cell-secondary">{r.code}</small>
            </td>
            <td>
              {r.actor_type}
              <small className="cell-secondary">{r.actor_id.slice(0, 8)}</small>
            </td>
            <td>{timestamp(r.created_at)}</td>
            <td>
              <details>
                <summary>View change</summary>
                <JsonView value={r.metadata} />
              </details>
            </td>
          </>
        );
      default:
        return <td>Unsupported module.</td>;
    }
  }
  return (
    <>
      <PageHeader title={title} description={descriptions[module] || ""}>
        <Refresh onClick={() => void state.reload()} />
      </PageHeader>
      <section className="panel">
        <div className="search-row">
          <input
            className="module-search"
            aria-label={`Search ${title}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${title.toLowerCase()}`}
          />
          <span className="fine">{rows.length} records</span>
        </div>
        <ErrorBox message={state.error || error} />
        {state.loading ? (
          <Busy />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {(columns[module] || ["Record"]).map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>{cells(r)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </section>
      {module === "assets" && <AssetForm onSaved={state.reload} />}
    </>
  );
}
function AssetForm({ onSaved }: { onSaved: () => Promise<void> }) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <section className="panel form-panel">
      <h2>Add inventory</h2>
      <p className="text-muted">
        Available inventory can be reserved by the next eligible workflow.
      </p>
      <ErrorBox message={error} />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const form = e.currentTarget;
          try {
            const f = Object.fromEntries(new FormData(form));
            await api("assets", {
              method: "POST",
              body: JSON.stringify({
                ...f,
                specifications: {
                  model: f.model,
                  memory: f.memory,
                  storage: f.storage,
                },
              }),
            });
            form.reset();
            await onSaved();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          {[
            ["code", "Asset code"],
            ["name", "Asset name"],
            ["serial_number", "Serial number"],
            ["location", "Location"],
            ["model", "Model"],
            ["memory", "Memory"],
            ["storage", "Storage"],
          ].map(([k, l]) => (
            <label key={k}>
              {l}
              <input name={k} required />
            </label>
          ))}
          <label>
            Asset category
            <select name="category">
              <option value="engineering_laptop">Engineering laptop</option>
              <option value="standard_laptop">Standard laptop</option>
            </select>
          </label>
        </div>
        <button className="button primary" disabled={busy}>
          <Plus size={16} />
          {busy ? "Adding…" : "Add available asset"}
        </button>
      </form>
    </section>
  );
}
export function Policies({ context }: { context: Row }) {
  const state = useApi<Row[]>("modules/policies"),
    [selected, setSelected] = useState<Row | null>(null),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  return (
    <>
      <PageHeader
        title="Organization policies"
        description="Backend-enforced rules. Claude and web forms use the same approved policy."
      />
      <ErrorBox message={state.error || error} />
      {success && (
        <p className="form-success" role="status">
          {success}
        </p>
      )}
      <section className="panel">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Policy</th>
                <th>Type</th>
                <th>Version</th>
                <th>Required documents</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(state.data || context.policies).map((p: Row) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td>{human(p.entity_type)}</td>
                  <td>v{p.version}</td>
                  <td>
                    {p.configuration.required_documents.map(human).join(", ")}
                  </td>
                  <td>
                    <button
                      className="button secondary small"
                      onClick={() => {
                        setSelected(p);
                        setText(JSON.stringify(p.configuration, null, 2));
                        setSuccess("");
                      }}
                    >
                      Inspect {context.actor.role === "owner" ? "& edit" : ""}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {selected && (
        <section className="panel form-panel">
          <h2>
            {selected.name} · v{selected.version}
          </h2>
          <p>
            Only owners can save policy changes. Manager and department
            identifiers must refer to existing organization records.
          </p>
          <textarea
            aria-label="Policy configuration"
            className="code-input"
            rows={20}
            value={text}
            onChange={(e) => setText(e.target.value)}
            readOnly={context.actor.role !== "owner"}
          />
          <div className="actions">
            <button
              className="button secondary"
              onClick={() => setSelected(null)}
            >
              Close
            </button>
            {context.actor.role === "owner" && (
              <button
                className="button primary"
                onClick={async () => {
                  setError("");
                  try {
                    const r = await api("policies/" + selected.id, {
                      method: "PATCH",
                      body: JSON.stringify({
                        version: selected.version,
                        configuration: JSON.parse(text),
                      }),
                    });
                    setSuccess(
                      `Policy version ${r.version} saved. ${r.existing_workflows}`,
                    );
                    setSelected(null);
                    await state.reload();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Save policy version
              </button>
            )}
          </div>
          <details>
            <summary>Organization identifiers</summary>
            <JsonView
              value={{
                departments: context.departments,
                managers: context.managers,
                applications: context.applications,
              }}
            />
          </details>
        </section>
      )}
    </>
  );
}
export function Integrations({ context }: { context: Row }) {
  return (
    <>
      <PageHeader
        title="Integrations"
        description="Employee account provisioning and development sessions."
      />
      <section className="panel">
        <h2>UiPath Maestro</h2>
        <p>
          HR confirms joining on the employee profile. UiPath runs the approved
          provisioning policy for Outlook, Teams, Jira, and GitHub.
        </p>
        <Badge
          status={context.uipath_enabled ? "configured" : "not configured"}
        />
      </section>
      <section className="panel">
        <h2>Entire</h2>
        <p>
          Development sessions are linked to commits in Entire. Employee
          provisioning results are recorded in the employee profile and UiPath
          job history.
        </p>
        <a href="https://entire.com/gh/chapalaumesh209/codex-project/sessions">
          View development sessions
        </a>
      </section>
    </>
  );
}
export function SettingsPage({
  context,
  reload,
}: {
  context: Row;
  reload: () => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    o = context.organization;
  return (
    <>
      <PageHeader
        title="Settings"
        description="Organization identity, working context and reviewer access."
      />
      <section className="panel form-panel">
        <h2>Organization profile</h2>
        <ErrorBox message={error} />
        {saved && (
          <p className="form-success" role="status">
            Organization profile saved.
          </p>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            try {
              await api("settings", {
                method: "PATCH",
                body: JSON.stringify(f),
              });
              setSaved(true);
              await reload();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <div className="form-grid">
            <label>
              Organization name
              <input name="name" defaultValue={o.name} required />
            </label>
            <label>
              Company email domain
              <input
                name="email_domain"
                defaultValue={o.email_domain}
                required
              />
            </label>
            <label className="span-two">
              Registered address
              <textarea name="address" defaultValue={o.address} />
            </label>
          </div>
          <button
            className="button primary"
            disabled={context.actor.role !== "owner"}
          >
            Save organization
          </button>
        </form>
      </section>
      <section className="panel form-panel">
        <h2>Working context</h2>
        <dl className="facts">
          <dt>Currency</dt>
          <dd>{o.currency}</dd>
          <dt>Locations</dt>
          <dd>{o.settings.work_locations?.join(", ")}</dd>
          <dt>Working hours</dt>
          <dd>{o.settings.working_hours}</dd>
          <dt>Timezone</dt>
          <dd>{o.settings.timezone}</dd>
          <dt>Your role</dt>
          <dd>{human(context.actor.role)}</dd>
        </dl>
        <h3>Departments and approved managers</h3>
        {context.departments.map((d: Row) => (
          <div className="record-row" key={d.id}>
            <strong>{d.name}</strong>
            <span>
              {context.managers
                .filter((m: Row) => m.department_id === d.id)
                .map((m: Row) => m.full_name)
                .join(", ") || "No active manager"}
            </span>
          </div>
        ))}
        <p className="fine">
          This workspace uses synthetic data. Organization member provisioning
          is restricted to the database operator; public self-registration is
          disabled.
        </p>
      </section>
    </>
  );
}
