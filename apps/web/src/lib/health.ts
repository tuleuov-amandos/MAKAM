export type DatabaseStatus = "ok" | "not_configured" | "error";
/** Whether the tables created by Prisma migrations exist. */
export type SchemaStatus = "ok" | "missing" | "unknown";

/** Tables every deployment needs. Update when a migration adds a required table. */
export const REQUIRED_TABLES = ["Project", "ProjectVersion"] as const;

export interface HealthReport {
  status: "ok" | "degraded";
  database: DatabaseStatus;
  schema: SchemaStatus;
  /** Git commit the deployment was built from, when known. */
  commit: string | null;
  environment: string;
}

/** Minimal surface of the database client needed for a health check. */
export interface Pingable {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export async function checkDatabase(
  db: Pingable | null,
  timeoutMs = 3000,
): Promise<DatabaseStatus> {
  if (!db) return "not_configured";
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      db.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("database ping timed out")), timeoutMs);
      }),
    ]);
    return "ok";
  } catch {
    return "error";
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks that the migrated tables exist (e.g. migrations were applied to a new
 * Neon database). Only meaningful when the database itself is reachable.
 */
export async function checkSchema(db: Pingable): Promise<SchemaStatus> {
  try {
    const rows = await db.$queryRaw<{ name: string; present: boolean }[]>`
      SELECT t.name, to_regclass(format('public.%I', t.name)) IS NOT NULL AS present
      FROM unnest(${[...REQUIRED_TABLES]}::text[]) AS t(name)`;
    return rows.length === REQUIRED_TABLES.length && rows.every((r) => r.present)
      ? "ok"
      : "missing";
  } catch {
    return "unknown";
  }
}

export function buildHealthReport(
  database: DatabaseStatus,
  env: Record<string, string | undefined>,
  schema: SchemaStatus = "unknown",
): HealthReport {
  return {
    // A missing database is an expected state before it is connected, not a failure.
    status: database === "error" || schema === "missing" ? "degraded" : "ok",
    database,
    schema,
    commit: (env.VERCEL_GIT_COMMIT_SHA || env.GIT_COMMIT_SHA || "").slice(0, 7) || null,
    environment: env.VERCEL_ENV ?? env.NODE_ENV ?? "unknown",
  };
}
