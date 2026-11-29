"use client";
import { useEffect, useRef, useState } from "react";
import {
  Layers3,
  ShieldCheck,
  LogOut,
  CheckCircle2,
  FileDown,
  ExternalLink,
} from "lucide-react";
import {
  api,
  Busy,
  ErrorBox,
  Badge,
  Progress,
  human,
  timestamp,
  download,
  type Row,
} from "./common";
import { Documents, EditProfile } from "./profiles";
import { portalPath, portalStorageKey } from "@/lib/portal-links";
export function Portal({
  expectedEntityId,
  expectedEntityType,
}: {
  expectedEntityId?: string;
  expectedEntityType?: "employee" | "vendor";
}) {
  const [token, setToken] = useState(""),
    [data, setData] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [tab, setTab] = useState("overview"),
    [busy, setBusy] = useState(false),
    [app, setApp] = useState<Row | null>(null);
  const invitation = useRef<{ id?: string; token: string } | null>(null);
  const loadSequence = useRef(0);
  useEffect(() => {
    function openInvitation() {
      setData(null);
      setError("");
      const lastId = sessionStorage.getItem("of_portal_last_entity");
      const cached = expectedEntityId
        ? sessionStorage.getItem(portalStorageKey(expectedEntityId))
        : sessionStorage.getItem("of_portal") ||
          (lastId ? sessionStorage.getItem(portalStorageKey(lastId)) : "");
      const raw =
        window.location.hash.slice(1) ||
        (invitation.current?.id === expectedEntityId
          ? invitation.current?.token
          : "") ||
        cached ||
        "";
      // Retain the in-flight credential during React effect replay without caching
      // an unverified invitation in browser storage. Never reuse it for another ID.
      invitation.current = { id: expectedEntityId, token: raw };
      // Keep invitation credentials out of the address bar and browsing history.
      history.replaceState(null, "", window.location.pathname);
      setToken(raw);
      if (raw) void load(raw);
      else
        setError(
          "Open the secure invitation sent by your organization. Invitation links expire after 7 days.",
        );
    }
    openInvitation();
    window.addEventListener("hashchange", openInvitation);
    return () => {
      window.removeEventListener("hashchange", openInvitation);
      loadSequence.current++;
    };
  }, [expectedEntityId, expectedEntityType]);
  async function load(raw = token) {
    const sequence = ++loadSequence.current;
    try {
      const result = await api(
        "portal",
        {
          headers: expectedEntityId
            ? { "x-portal-entity-id": expectedEntityId }
            : {},
        },
        raw,
      );
      if (sequence !== loadSequence.current) return;
      if (expectedEntityType && result.entity.type !== expectedEntityType)
        throw new Error(
          "This invitation does not match this employee portal.",
        );
      sessionStorage.setItem(portalStorageKey(result.entity.id), raw);
      sessionStorage.setItem("of_portal_last_entity", result.entity.id);
      sessionStorage.removeItem("of_portal");
      history.replaceState(null, "", portalPath(result.entity));
      setData(result);
      setError("");
    } catch (e) {
      if (sequence !== loadSequence.current) return;
      setData(null);
      setError((e as Error).message);
    }
  }
  const e = data?.entity;
  return (
    <div className="portal-page">
      <header className="portal-header">
        <a href={e ? portalPath(e) : "/portal"} className="brand">
          <Layers3 />
          OnboardFlow
        </a>
        <div className="actions">
          <span className="fine">Secure self-service</span>
          {token && (
            <button
              className="button secondary small"
              onClick={() => {
                const id =
                  e?.id ||
                  expectedEntityId ||
                  sessionStorage.getItem("of_portal_last_entity");
                if (id) sessionStorage.removeItem(portalStorageKey(id));
                if (sessionStorage.getItem("of_portal_last_entity") === id)
                  sessionStorage.removeItem("of_portal_last_entity");
                sessionStorage.removeItem("of_portal");
                invitation.current = null;
                loadSequence.current++;
                setToken("");
                setData(null);
                setError(
                  "Signed out of this portal. Open your invitation to return.",
                );
              }}
            >
              <LogOut size={15} />
              Sign out
            </button>
          )}
        </div>
      </header>
      <main className="portal-main">
        <ErrorBox message={error} />
        {token && !data && !error ? (
          <Busy />
        ) : (
          data && (
            <>
              <div className="portal-welcome">
                <div className="initials large">
                  {e.name
                    .split(" ")
                    .map((s: string) => s[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <div>
                  <h1>Welcome, {e.name}.</h1>
                  <p>
                    {e.code} · {e.profile.designation || e.profile.category} ·{" "}
                    {data.organization_name}
                  </p>
                </div>
                <Badge status={e.status} />
              </div>
              <div className="profile-summary">
                <div>
                  <span>Automated setup</span>
                  <Badge
                    status={data.workflow?.setup_status || "not_applicable"}
                  />
                </div>
                <div>
                  <span>Overall onboarding</span>
                  <Badge status={data.workflow?.status || e.status} />
                </div>
                <div>
                  <span>Workflow progress</span>
                  <Progress value={data.workflow?.progress || 0} />
                </div>
              </div>
              <nav className="detail-tabs" aria-label="Portal sections">
                {[
                  "overview",
                  "information",
                  "documents",
                  ...(e.type === "employee" ? ["workspaces"] : []),
                  "communications",
                ].map((t) => (
                  <button
                    className={tab === t ? "active" : ""}
                    onClick={() => {
                      setTab(t);
                      setApp(null);
                    }}
                    key={t}
                  >
                    {human(t)}
                  </button>
                ))}
              </nav>
              {tab === "information" ? (
                <EditProfile data={data} saved={setData} portal={token} />
              ) : tab === "documents" ? (
                <>
                  <Documents
                    data={data}
                    required={
                      data.workflow?.policy_snapshot.required_documents || []
                    }
                    refresh={() => load()}
                    portal={token}
                  />
                  <section className="panel form-panel">
                    <h2>Review and accept agreements</h2>
                    <p>
                      Download and review the latest version before accepting.
                      This records a portal acknowledgement, not a verified
                      electronic signature.
                    </p>
                    {data.documents
                      .filter(
                        (d: Row) =>
                          d.requires_acceptance &&
                          !data.documents.some(
                            (x: Row) =>
                              x.kind === d.kind && x.version > d.version,
                          ),
                      )
                      .map((d: Row) => (
                        <article className="agreement" key={d.id}>
                          <div className="split">
                            <strong>
                              {d.title} · v{d.version}
                            </strong>
                            <Badge status={d.status} />
                          </div>
                          <button
                            className="button secondary small"
                            onClick={async () => {
                              try {
                                await download(
                                  "portal/document/" + d.id,
                                  d.filename,
                                  token,
                                );
                              } catch (e) {
                                setError((e as Error).message);
                              }
                            }}
                          >
                            <FileDown size={15} />
                            Review document
                          </button>
                          {!d.accepted_at && (
                            <form
                              onSubmit={async (ev) => {
                                ev.preventDefault();
                                const f = new FormData(ev.currentTarget);
                                setBusy(true);
                                setError("");
                                try {
                                  setData(
                                    await api(
                                      "portal/action",
                                      {
                                        method: "POST",
                                        body: JSON.stringify({
                                          action: "accept_document",
                                          data: {
                                            document_id: d.id,
                                            accepted: true,
                                            name: f.get("name"),
                                          },
                                        }),
                                      },
                                      token,
                                    ),
                                  );
                                } catch (e) {
                                  setError((e as Error).message);
                                } finally {
                                  setBusy(false);
                                }
                              }}
                            >
                              <label>
                                Your name
                                <input
                                  name="name"
                                  minLength={2}
                                  maxLength={150}
                                  required
                                />
                              </label>
                              <label className="checkbox">
                                <input type="checkbox" required />I have
                                reviewed this version and accept its terms.
                              </label>
                              <button
                                className="button primary"
                                disabled={busy}
                              >
                                Record my acceptance
                              </button>
                            </form>
                          )}
                        </article>
                      ))}
                  </section>
                </>
              ) : tab === "workspaces" ? (
                <section className="panel form-panel">
                  <h2>Your internal workspaces</h2>
                  <p>
                    Every opening is checked against your current active access
                    grants.
                  </p>
                  {data.access
                    .filter((g: Row) => g.status === "active")
                    .map((g: Row) => (
                      <div className="record-row" key={g.id}>
                        <div>
                          <strong>{g.name}</strong>
                          <p>{human(g.permission_role)} access</p>
                        </div>
                        <button
                          className="button secondary"
                          onClick={async () => {
                            try {
                              setApp(
                                await api(
                                  "portal/application/" + g.slug,
                                  {},
                                  token,
                                ),
                              );
                            } catch (e) {
                              setError((e as Error).message);
                            }
                          }}
                        >
                          Open workspace
                        </button>
                      </div>
                    ))}
                  {app && (
                    <article className="workspace-resource">
                      <h3>{app.application}</h3>
                      <Badge status="active" />
                      {app.resources.map((r: string) => (
                        <p key={r}>{r}</p>
                      ))}
                    </article>
                  )}
                </section>
              ) : tab === "communications" ? (
                <section className="panel form-panel">
                  <h2>Organization messages</h2>
                  {data.notifications.map((n: Row) => (
                    <article className="notification" key={n.id}>
                      <h3>{n.subject}</h3>
                      <p>{n.message}</p>
                      <small>{timestamp(n.created_at)}</small>
                    </article>
                  ))}
                </section>
              ) : (
                <div className="detail-columns">
                  <section className="panel form-panel">
                    <h2>Your onboarding</h2>
                    <dl className="facts">
                      {Object.entries(e.profile)
                        .filter(
                          ([k]) => !k.endsWith("_id") && !k.endsWith("_minor"),
                        )
                        .map(([k, v]) => (
                          <div key={k}>
                            <dt>{human(k)}</dt>
                            <dd>{String(v || "Required")}</dd>
                          </div>
                        ))}
                    </dl>
                    <button
                      className="button secondary"
                      onClick={() => setTab("information")}
                    >
                      Update contact information
                    </button>
                    {data.calendar.map((c: Row) => (
                      <div className="portal-orientation" key={c.id}>
                        <h3>Orientation</h3>
                        <p>{timestamp(c.start_time)} IST</p>
                        <Badge status={c.status} />
                        <p>{c.materials}</p>
                      </div>
                    ))}
                    {data.assets
                      .filter((a: Row) => a.status !== "released")
                      .map((a: Row) => (
                        <div className="portal-orientation" key={a.id}>
                          <h3>Your asset</h3>
                          <p>
                            {a.code} · {a.name}
                          </p>
                          <Badge status={a.status} />
                          <p className="fine">
                            Reserved assets await a separate physical handover.
                          </p>
                        </div>
                      ))}
                  </section>
                  <section className="panel form-panel">
                    <h2>What’s next</h2>
                    {data.remaining_actions.length ? (
                      data.remaining_actions.map((r: Row) => (
                        <div className="pending-action" key={r.operation}>
                          <strong>{human(r.operation)}</strong>
                          <p>{r.reason}</p>
                          {r.missing_fields?.length > 0 && (
                            <p>
                              Information:{" "}
                              {r.missing_fields.map(human).join(", ")}
                            </p>
                          )}
                          {r.missing_documents?.length > 0 && (
                            <p>
                              Documents:{" "}
                              {r.missing_documents.map(human).join(", ")}
                            </p>
                          )}
                        </div>
                      ))
                    ) : (
                      <p>All required workflow operations are complete.</p>
                    )}
                    <button
                      className="button primary"
                      onClick={() => setTab("documents")}
                    >
                      Review documents
                    </button>
                    <div className="security-note">
                      <ShieldCheck size={18} />
                      <p>
                        This invitation grants access to your profile only. Keep
                        the link private.
                      </p>
                    </div>
                  </section>
                </div>
              )}
            </>
          )
        )}
      </main>
      <footer className="portal-footer">
        OnboardFlow · One prompt. Complete onboarding.
        <span>Synthetic demonstration · No financial transactions</span>
      </footer>
    </div>
  );
}
