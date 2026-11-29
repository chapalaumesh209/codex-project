"use client";
import { useEffect, useState, useCallback, type ReactNode } from "react";
import {
  LoaderCircle,
  CheckCircle2,
  AlertCircle,
  Clock3,
  RefreshCw,
  FileText,
} from "lucide-react";
export type Row = Record<string, any>;
export async function api(
  path: string,
  options: RequestInit = {},
  portal?: string,
) {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData))
    headers.set("Content-Type", "application/json");
  if (portal) headers.set("x-portal-token", portal);
  const res = await fetch("/api/" + path, {
    ...options,
    headers,
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) {
    if (
      res.status === 401 &&
      !portal &&
      typeof window !== "undefined" &&
      path !== "auth/login" &&
      window.location.pathname !== "/login"
    )
      window.location.assign(
        "/login?next=" +
          encodeURIComponent(window.location.pathname + window.location.search),
      );
    throw new Error(data.error || "Request failed.");
  }
  return data;
}
export function useApi<T = any>(path: string, portal?: string) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api(path, {}, portal));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path, portal]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}
export function Busy() {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={20} /> Loading workspace…
    </div>
  );
}
export function ErrorBox({ message }: { message: string }) {
  return message ? (
    <p className="form-error" role="status" aria-live="polite">
      {message}
    </p>
  ) : null;
}
export const human = (v: unknown) =>
  String(v ?? "—")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
export const money = (v: unknown, currency = "INR") =>
  v == null
    ? "Required"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(Number(v) / 100);
export const timestamp = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      })
    : "—";
export const shortDate = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "—";
export function Badge({ status }: { status: unknown }) {
  const s = String(status || "pending");
  const cls = [
    "completed",
    "active",
    "available",
    "accepted",
    "approved",
    "generated",
    "recorded",
    "attended",
    "processed_unverified",
  ].includes(s)
    ? "good"
    : ["failed", "rejected", "revoked"].includes(s)
      ? "bad"
      : [
            "blocked",
            "pending_acceptance",
            "waiting_for_information",
            "waiting_for_human_approval",
            "breakdown_incomplete",
            "onboarding",
            "reserved",
            "awaiting_processing",
          ].includes(s)
        ? "warn"
        : "neutral";
  return <span className={"badge " + cls}>{human(s)}</span>;
}
export function Empty({
  title = "No records yet",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <FileText size={28} />
      <h3>{title}</h3>
      <p>
        {children ||
          "Records appear here after a real onboarding operation runs."}
      </p>
    </div>
  );
}
export function Progress({ value = 0 }: { value?: number }) {
  return (
    <span className="progress-wrap">
      <span
        className="progress"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: value + "%" }} />
      </span>
      <span>{value}%</span>
    </span>
  );
}
export function OperationIcon({ status }: { status: string }) {
  return status === "completed" ? (
    <CheckCircle2 size={18} className="text-good" />
  ) : status === "failed" ? (
    <AlertCircle size={18} className="text-bad" />
  ) : (
    <Clock3 size={18} className="text-muted" />
  );
}
export function Refresh({ onClick }: { onClick: () => void }) {
  return (
    <button className="button secondary small" onClick={onClick}>
      <RefreshCw size={15} />
      Refresh
    </button>
  );
}
export async function download(
  path: string,
  filename: string,
  portal?: string,
) {
  const res = await fetch("/api/" + path, {
    headers: portal ? { "x-portal-token": portal } : {},
  });
  if (!res.ok) {
    const d = await res.json();
    throw new Error(d.error || "Download failed.");
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function JsonView({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>;
}
