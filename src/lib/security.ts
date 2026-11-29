import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { AppError, pool } from "./db";
export const token = () => randomBytes(32).toString("base64url");
export const hash = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
export function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function passwordValid(password: string, stored: string) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const wanted = Buffer.from(expected, "hex");
  return wanted.length === actual.length && timingSafeEqual(wanted, actual);
}
function key() {
  const k = process.env.DATA_ENCRYPTION_KEY;
  if (!k || !/^[a-f0-9]{64}$/i.test(k))
    throw new AppError(
      503,
      "Configure DATA_ENCRYPTION_KEY with 32 random bytes before storing sensitive information.",
    );
  return Buffer.from(k, "hex");
}
export function encrypt(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    body.toString("base64url"),
  ].join(".");
}
export function decrypt(value: string) {
  const [iv, tag, body] = value
    .split(".")
    .map((s) => Buffer.from(s, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", key(), iv);
  cipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([cipher.update(body), cipher.final()]).toString(),
  );
}
export async function rateLimit(key: string, limit = 100, seconds = 60) {
  const { rows } = await pool.query(
    `INSERT INTO rate_limits(key,count,resets_at) VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.resets_at<now() THEN 1 ELSE rate_limits.count+1 END,resets_at=CASE WHEN rate_limits.resets_at<now() THEN now()+$2*interval '1 second' ELSE rate_limits.resets_at END RETURNING count`,
    [hash(key), seconds],
  );
  if (rows[0].count > limit)
    throw new AppError(
      429,
      "Too many requests. Please try again shortly.",
      "rate_limited",
    );
}
export function origin() {
  const u = process.env.APP_URL;
  if (!u) throw new AppError(503, "APP_URL is not configured.");
  const parsed = new URL(u);
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:")
    throw new AppError(503, "Production APP_URL must use HTTPS.");
  return parsed.origin;
}
export function checkOrigin(req: Request) {
  const v = req.headers.get("origin");
  if (v && v !== origin()) {
    let localAlias = false;
    try {
      const configured = new URL(origin());
      const supplied = new URL(v);
      const request = new URL(req.url);
      const loopback = (host: string) =>
        ["localhost", "127.0.0.1", "[::1]"].includes(host);
      // Development aliases must stay on the same protocol and port. Production
      // always requires the exact configured origin, preserving CSRF protection.
      localAlias =
        process.env.NODE_ENV !== "production" &&
        loopback(configured.hostname) &&
        loopback(supplied.hostname) &&
        loopback(request.hostname) &&
        configured.protocol === supplied.protocol &&
        configured.port === supplied.port &&
        request.protocol === supplied.protocol &&
        request.port === supplied.port &&
        !supplied.username &&
        !supplied.password;
    } catch {
      /* An invalid origin remains forbidden. */
    }
    if (!localAlias) throw new AppError(403, "Request origin is not allowed.");
  }
  if (!v && req.headers.get("sec-fetch-site") === "cross-site")
    throw new AppError(403, "Cross-site request is not allowed.");
}
export const safeJson = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v,
    ),
  );
