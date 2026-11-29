"use client";
import { useState } from "react";
import { Layers3, ShieldCheck } from "lucide-react";
import { api, ErrorBox } from "./common";
import { safeNextPath } from "@/lib/navigation";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
export function Signup() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="auth-layout">
      <section className="auth-story">
        <div className="brand">
          <Layers3 />
          OnboardFlow
        </div>
        <div>
          <h1>
            Your workspace.
            <br />
            Ready to onboard.
          </h1>
          <p>
            Create an organization workspace to manage employee onboarding under
            your policies.
          </p>
          <div className="auth-proof">
            <ShieldCheck />
            <span>Your records stay inside your organization.</span>
          </div>
        </div>
        <p className="auth-footer">Employee onboarding</p>
      </section>
      <section className="auth-form">
        <div>
          <h2>Create your workspace</h2>
          <p className="text-muted">
            Start with sample managers, policies and inventory. Review these
            settings before real onboarding.
          </p>
          <ErrorBox message={error} />
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              const form = new FormData(e.currentTarget);
              try {
                await api("auth/register", {
                  method: "POST",
                  body: JSON.stringify(Object.fromEntries(form)),
                });
                window.location.assign(
                  safeNextPath(
                    new URLSearchParams(window.location.search).get("next"),
                    window.location.origin,
                  ),
                );
              } catch (err) {
                setError((err as Error).message);
                setBusy(false);
              }
            }}
          >
            <label>
              Workspace name
              <input
                name="organization_name"
                required
                minLength={2}
                maxLength={120}
                autoComplete="organization"
                placeholder="Your company"
              />
            </label>
            <label>
              Your name
              <input
                name="full_name"
                required
                minLength={2}
                maxLength={120}
                autoComplete="name"
              />
            </label>
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="username"
                placeholder="you@company.com"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                required
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={128}
                autoComplete="new-password"
                aria-describedby="password-hint"
              />
            </label>
            <p className="fine" id="password-hint">
              Use at least {PASSWORD_MIN_LENGTH} characters. Email verification
              and password-reset emails are not available yet; keep your
              password safe.
            </p>
            <button className="button primary full" disabled={busy}>
              {busy ? "Creating workspace…" : "Create workspace"}
            </button>
          </form>
          <p className="fine">
            Already registered?{" "}
            <a
              href="/login"
              className="text-link"
              onClick={(e) => {
                e.preventDefault();
                window.location.assign("/login" + window.location.search);
              }}
            >
              Sign in
            </a>
          </p>
        </div>
      </section>
    </main>
  );
}
