import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { buildHealthReport, checkDatabase, checkSchema } from "@/lib/health";

export async function GET() {
  await connection(); // always evaluate at request time
  let db = null;
  try {
    db = getDb();
  } catch {
    // Invalid configuration: report as a database error without leaking details.
    return Response.json(buildHealthReport("error", process.env), { status: 503 });
  }
  const database = await checkDatabase(db);
  const schema = db && database === "ok" ? await checkSchema(db) : "unknown";
  const report = buildHealthReport(database, process.env, schema);
  return Response.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
