import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test as setup } from "@playwright/test";
import { E2E_USER, STORAGE_STATE } from "./auth-state";

/**
 * Signs in the e2e user once and keeps the cookie for all tests. The user and
 * company are created in the test database on the first run.
 */
setup("sign in the e2e user", async ({ request }) => {
  mkdirSync(dirname(STORAGE_STATE), { recursive: true });
  if (process.env.E2E_EXPECT_DATABASE !== "1") {
    writeFileSync(STORAGE_STATE, JSON.stringify({ cookies: [], origins: [] }));
    return;
  }
  let res = await request.post("/api/auth/login", { data: { email: E2E_USER.email, password: E2E_USER.password } });
  if (res.status() === 401) res = await request.post("/api/auth/register", { data: E2E_USER });
  expect(res.ok(), await res.text()).toBe(true);
  await request.storageState({ path: STORAGE_STATE });
});
