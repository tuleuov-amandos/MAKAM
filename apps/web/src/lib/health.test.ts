import { describe, expect, it } from "vitest";
import { buildHealthReport, checkDatabase, checkSchema, REQUIRED_TABLES, type Pingable } from "./health";

const okDb: Pingable = { $queryRaw: async <T,>() => [{ "?column?": 1 }] as T };
const failingDb: Pingable = {
  $queryRaw: async () => {
    throw new Error("connection refused");
  },
};
const hangingDb: Pingable = { $queryRaw: () => new Promise(() => {}) };

describe("checkDatabase", () => {
  it("reports not_configured when there is no client", async () => {
    expect(await checkDatabase(null)).toBe("not_configured");
  });
  it("reports ok when the ping succeeds", async () => {
    expect(await checkDatabase(okDb)).toBe("ok");
  });
  it("reports error when the ping fails", async () => {
    expect(await checkDatabase(failingDb)).toBe("error");
  });
  it("reports error when the ping times out", async () => {
    expect(await checkDatabase(hangingDb, 20)).toBe("error");
  });
});

describe("buildHealthReport", () => {
  it("is ok when the database is not configured yet", () => {
    expect(buildHealthReport("not_configured", {}).status).toBe("ok");
  });
  it("is degraded on database error", () => {
    expect(buildHealthReport("error", {}).status).toBe("degraded");
  });
  it("includes the short commit and Vercel environment", () => {
    const r = buildHealthReport("ok", { VERCEL_GIT_COMMIT_SHA: "abcdef1234567", VERCEL_ENV: "preview" });
    expect(r).toEqual({
      status: "ok",
      database: "ok",
      schema: "unknown",
      commit: "abcdef1",
      environment: "preview",
    });
  });
  it("reports commit as null when the build arg is empty", () => {
    expect(buildHealthReport("ok", { GIT_COMMIT_SHA: "" }).commit).toBeNull();
  });
});

const tablesDb = (present: Record<string, boolean>): Pingable => ({
  $queryRaw: async <T,>() =>
    REQUIRED_TABLES.map((name) => ({ name, present: present[name] ?? false })) as T,
});

describe("checkSchema", () => {
  it("is ok when all required tables exist", async () => {
    expect(await checkSchema(tablesDb({ Project: true, ProjectVersion: true }))).toBe("ok");
  });
  it("is missing when any table is absent (migrations not applied)", async () => {
    expect(await checkSchema(tablesDb({ Project: true }))).toBe("missing");
  });
  it("is unknown when the query fails", async () => {
    expect(await checkSchema(failingDb)).toBe("unknown");
  });
  it("makes the report degraded when tables are missing", () => {
    expect(buildHealthReport("ok", {}, "missing").status).toBe("degraded");
  });
});
