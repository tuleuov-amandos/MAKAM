// Applies Prisma migrations during a Vercel Preview build, before `next build`.
//
// Why: the Preview database is configured only in Vercel, so applying
// migrations by hand needs credentials that are not available elsewhere.
// `prisma migrate deploy` only applies new migrations and never drops data.
//
// Runs only when VERCEL_ENV=preview. Local builds, CI, Docker and Production
// are untouched (Production builds are also disabled by vercel.json).
// Migrations need a direct (non-pooled) connection; a pooled DATABASE_URL is
// never used for them.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Direct-connection variables, in priority order (the Neon integration sets the last two). */
export const DIRECT_URL_VARS = ["DIRECT_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING"];

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ run: false, reason: string } | { run: true, source: string, url: string }}
 */
export function planPreviewMigration(env) {
  if (env.VERCEL_ENV !== "preview") {
    return { run: false, reason: "not a Vercel Preview build" };
  }
  for (const name of DIRECT_URL_VARS) {
    const url = env[name];
    if (url) return { run: true, source: name, url };
  }
  return {
    run: false,
    reason: `no direct database URL (${DIRECT_URL_VARS.join(", ")}) is set`,
  };
}

function main() {
  const plan = planPreviewMigration(process.env);
  if (!plan.run) {
    console.log(`[preview-migrate] skipped: ${plan.reason}`);
    return;
  }
  // Only the variable name is logged, never the URL: it contains the password.
  console.log(`[preview-migrate] applying migrations using ${plan.source}`);
  const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DIRECT_URL: plan.url },
  });
  if (result.status !== 0) {
    console.error("[preview-migrate] prisma migrate deploy failed");
    process.exit(result.status ?? 1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main();
}
