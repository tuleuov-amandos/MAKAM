import { describe, expect, it } from "vitest";
import { planPreviewMigration } from "./preview-migrate.mjs";

const direct = "postgresql://u:p@ep-x.neon.tech/db";
const pooled = "postgresql://u:p@ep-x-pooler.neon.tech/db";

describe("planPreviewMigration", () => {
  it("skips outside Vercel Preview", () => {
    expect(planPreviewMigration({ DIRECT_URL: direct }).run).toBe(false);
    expect(planPreviewMigration({ VERCEL_ENV: "production", DIRECT_URL: direct }).run).toBe(false);
    expect(planPreviewMigration({ VERCEL_ENV: "development", DIRECT_URL: direct }).run).toBe(false);
  });
  it("uses DIRECT_URL on Preview", () => {
    expect(planPreviewMigration({ VERCEL_ENV: "preview", DIRECT_URL: direct })).toEqual({
      run: true,
      source: "DIRECT_URL",
      url: direct,
    });
  });
  it("falls back to the Neon integration's unpooled URL", () => {
    const plan = planPreviewMigration({ VERCEL_ENV: "preview", DATABASE_URL_UNPOOLED: direct });
    expect(plan).toMatchObject({ run: true, source: "DATABASE_URL_UNPOOLED" });
  });
  it("never migrates through the pooled DATABASE_URL", () => {
    const plan = planPreviewMigration({ VERCEL_ENV: "preview", DATABASE_URL: pooled });
    expect(plan.run).toBe(false);
  });
  it("treats empty variables as unset", () => {
    expect(planPreviewMigration({ VERCEL_ENV: "preview", DIRECT_URL: "" }).run).toBe(false);
  });
});
