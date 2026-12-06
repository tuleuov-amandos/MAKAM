export type DatabaseStatus = "ok" | "not_configured" | "error";

export interface HealthReport {
  status: "ok" | "degraded";
  database: DatabaseStatus;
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

export function buildHealthReport(
  database: DatabaseStatus,
  env: Record<string, string | undefined>,
): HealthReport {
  return {
    // A missing database is an expected state before it is connected, not a failure.
    status: database === "error" ? "degraded" : "ok",
    database,
    commit: (env.VERCEL_GIT_COMMIT_SHA || env.GIT_COMMIT_SHA || "").slice(0, 7) || null,
    environment: env.VERCEL_ENV ?? env.NODE_ENV ?? "unknown",
  };
}
