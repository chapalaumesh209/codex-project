import "dotenv/config";
import pg from "pg";
import { attachDatabasePool } from "@vercel/functions";
import { SUPABASE_CA_CERT } from "./supabase-ca";
// PostgreSQL DATE is a calendar date, not a midnight instant in the host timezone.
pg.types.setTypeParser(1082, (value) => value);
export type DB = pg.PoolClient;

function configuredRole(name: string, fallback: string) {
  const role = process.env[name] || fallback;
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role))
    throw new Error(`${name} must be a PostgreSQL role identifier.`);
  return role;
}

export const databaseRoles = {
  tenant: configuredRole("DATABASE_TENANT_ROLE", "onboardflow_tenant"),
  registration: configuredRole(
    "DATABASE_REGISTRATION_ROLE",
    "onboardflow_registration",
  ),
};

export function setDatabaseRole(db: DB, role: keyof typeof databaseRoles) {
  return db.query(`SET LOCAL ROLE ${pg.escapeIdentifier(databaseRoles[role])}`);
}
const globalDB = globalThis as unknown as { onboardflowPool?: pg.Pool };
export const pool =
  globalDB.onboardflowPool ??
  new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
    ssl:
      process.env.DATABASE_SSL === "true"
        ? {
            rejectUnauthorized: true,
            ca:
              process.env.DATABASE_SSL_CA?.replace(/\\n/g, "\n") ||
              SUPABASE_CA_CERT,
          }
        : undefined,
  });
if (process.env.NODE_ENV !== "production") globalDB.onboardflowPool = pool;
if (process.env.VERCEL) attachDatabasePool(pool);
export type Actor = {
  userId: string;
  orgId: string;
  role: string;
  source: "web" | "mcp" | "seed" | "portal" | "uipath";
  entityId?: string;
  tokenId?: string;
};
export async function transaction<T>(fn: (db: DB) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const r = await fn(db);
    await db.query("COMMIT");
    return r;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export async function tenant<T>(
  actor: Actor,
  fn: (db: DB) => Promise<T>,
): Promise<T> {
  return transaction(async (db) => {
    await setDatabaseRole(db, "tenant");
    await db.query("SELECT set_config('app.organization_id',$1,true)", [
      actor.orgId,
    ]);
    return fn(db);
  });
}
export async function one<T = Record<string, any>>(
  db: DB,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await db.query(sql, params)).rows[0];
}
export async function serial<T extends readonly (() => Promise<unknown>)[]>(
  tasks: T,
): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  const result: unknown[] = [];
  for (const task of tasks) result.push(await task());
  return result as { [K in keyof T]: Awaited<ReturnType<T[K]>> };
}
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "invalid_request",
  ) {
    super(message);
  }
}
export function requireRole(a: Actor, allowed: string[]) {
  if (a.role !== "owner" && !allowed.includes(a.role))
    throw new AppError(
      403,
      "Your role cannot perform this operation.",
      "forbidden",
    );
}
export async function audit(
  db: DB,
  a: Actor,
  action: string,
  entityId: string | null,
  metadata: unknown = {},
) {
  await db.query(
    "INSERT INTO audit_logs(organization_id,actor_id,actor_type,action,entity_id,metadata) VALUES($1,$2,$3,$4,$5,$6)",
    [a.orgId, a.userId, a.source, action, entityId, JSON.stringify(metadata)],
  );
}
