import { expect, test } from "@playwright/test";

test("home page renders the project status", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page).toHaveTitle("MAKAM Kitchen Studio");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kitchen Studio");
  // The streamed indicator replaces the "checking" fallback with a final state.
  const status = page.getByTestId("db-status");
  await expect(status).toBeVisible();
  await expect(page.getByTestId("db-status-pending")).toHaveCount(0);
  const expected = process.env.E2E_EXPECT_DATABASE === "1" ? "ok" : /^(ok|not_configured|error)$/;
  await expect(status).toHaveAttribute("data-status", expected);
  expect(errors).toEqual([]);
});

test("health endpoint responds with JSON", async ({ request }) => {
  const res = await request.get("/api/health");
  const body = await res.json();
  expect(["ok", "not_configured", "error"]).toContain(body.database);
  if (process.env.E2E_EXPECT_DATABASE === "1") {
    expect(res.status()).toBe(200);
    expect(body.database).toBe("ok");
    expect(body.schema).toBe("ok");
  }
});
