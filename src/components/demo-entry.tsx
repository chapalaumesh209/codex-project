"use client";

import { useEffect, useState } from "react";
import { Layers3 } from "lucide-react";
import { api } from "./common";
import { safeNextPath } from "@/lib/navigation";

export function DemoEntry() {
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("auth/demo", { method: "POST", body: "{}" })
      .then(() => {
        if (active) {
          const next = new URLSearchParams(window.location.search).get("next");
          window.location.replace(
            safeNextPath(next, window.location.origin),
          );
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "The demo workspace could not be started.",
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="auth-layout">
      <section className="auth-story">
        <div className="brand">
          <Layers3 />
          OnboardFlow
        </div>
        <div>
          <h1>
            Explore a fresh
            <br />
            onboarding workspace.
          </h1>
          <p>
            A private synthetic workspace is prepared for this browser session.
            No real employee accounts are created.
          </p>
        </div>
        <p className="auth-footer">Demo workspace · synthetic data</p>
      </section>
      <section className="auth-form">
        <div aria-live="polite">
          <h2>{error ? "Demo workspace unavailable" : "Preparing your demo"}</h2>
          <p className={error ? "text-bad" : "text-muted"}>
            {error || "Starting your private session…"}
          </p>
          {error && (
            <button
              className="button primary"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
