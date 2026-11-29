"use client";

import { useEffect, useState } from "react";
import { api, Badge, ErrorBox, useApi } from "./common";

type Run = {
  experience: string;
  corporate_email: string;
  github_login: string;
  job_key: string | null;
  status: Record<string, { state: string; detail: string }>;
  complete: boolean;
  running: boolean;
};

const products = Object.entries({
  outlook: "Outlook",
  teams: "Teams",
  jira: "Jira",
  github: "GitHub",
});

export function JoinerAccounts({
  employeeId,
  canConfirm,
}: {
  employeeId: string;
  canConfirm: boolean;
}) {
  const path = `entities/${employeeId}/accounts`;
  const {
    data,
    error: loadError,
    reload,
  } = useApi<{ enabled: boolean; run: Run | null }>(path);
  const [experience, setExperience] = useState("");
  const [email, setEmail] = useState("");
  const [githubLogin, setGithubLogin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = data?.run;
  const running = run?.running;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void reload();
    }, 5000);
    return () => clearInterval(timer);
  }, [running, reload]);

  return (
    <section className="panel">
      <h2>Work accounts</h2>
      <ErrorBox message={error || loadError} />
      {data && !data.enabled && (
        <p>UiPath provisioning has not been configured for this workspace.</p>
      )}
      {data?.enabled && run && (
        <>
          <p>
            {run.corporate_email}
            {run.github_login && <> · GitHub: {run.github_login}</>}
          </p>
          {run.job_key && (
            <p>
              UiPath job <code>{run.job_key}</code>
            </p>
          )}
          <ul>
            {products.map(([key, name]) => (
              <li key={key}>
                <strong>{name}</strong>{" "}
                <Badge status={run.status[key]?.state ?? "queued"} />{" "}
                {run.status[key]?.detail}
              </li>
            ))}
          </ul>
        </>
      )}
      {data?.enabled && canConfirm && !run?.complete && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            setBusy(true);
            try {
              await api(path, {
                method: "POST",
                body: JSON.stringify({
                  experience: run?.experience ?? experience,
                  corporate_email: run?.corporate_email ?? email,
                  github_login: run?.github_login ?? githubLogin,
                }),
              });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
              await reload();
            }
          }}
        >
          {!run && (
            <div className="form-grid">
              <label>
                Experience
                <select
                  value={experience}
                  onChange={(event) => setExperience(event.target.value)}
                  required
                >
                  <option value="">Select experience</option>
                  <option value="entry_level">Entry-level</option>
                  <option value="experienced">Experienced</option>
                </select>
              </label>
              <label>
                Approved Microsoft sign-in
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              <label>
                Verified GitHub username, if required
                <input
                  value={githubLogin}
                  onChange={(event) => setGithubLogin(event.target.value)}
                />
              </label>
            </div>
          )}
          <button className="button primary" disabled={busy || running}>
            {busy || running
              ? "UiPath run in progress"
              : run
                ? "Recheck or retry accounts"
                : "Confirm joining and provision accounts"}
          </button>
        </form>
      )}
    </section>
  );
}
