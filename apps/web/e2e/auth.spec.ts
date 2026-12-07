import { expect, test } from "@playwright/test";
import { STORAGE_STATE } from "./auth-state";

test.skip(process.env.E2E_EXPECT_DATABASE !== "1", "requires a database");
// These tests start signed out.
test.use({ storageState: { cookies: [], origins: [] } });

test("pages and API need a signed-in user; cross-site changes are refused", async ({ page, request }) => {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.get("/api/projects")).status()).toBe(401);
  expect((await request.put("/api/production-settings", { data: {} })).status()).toBe(401);
  const crossSite = await request.post("/api/auth/login", { data: {}, headers: { origin: "https://evil.example" } });
  expect(crossSite.status()).toBe(403);

  await page.getByLabel("Почта").fill("nobody@example.test");
  await page.getByLabel("Пароль").fill("wrong-password-1");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByTestId("login-error")).toHaveText("Неверная почта или пароль");
});

test("a company sees only its own data; the owner adds a designer with limited rights", async ({ page, browser, playwright, baseURL }) => {
  test.skip(test.info().project.name !== "chromium", "creates companies and users");
  const stamp = Date.now();
  const owner = { email: `owner-${stamp}@example.test`, password: "owner-password-1" };
  const designer = { email: `designer-${stamp}@example.test`, password: "designer-password-1" };

  // A project of another company (the e2e user's).
  const other = await playwright.request.newContext({ baseURL, storageState: STORAGE_STATE });
  const foreign = await other.post("/api/projects", { data: { name: "Чужой проект", template: { type: "rectangle", width: 3000, depth: 3000 } } });
  const foreignId = (await foreign.json()).project.id as string;

  // Register a new company.
  await page.goto("/register");
  await page.getByLabel("Компания").fill(`Мебель ${stamp}`);
  await page.getByLabel("Ваше имя").fill("Айгерим");
  await page.getByLabel("Почта").fill(owner.email);
  await page.getByLabel("Пароль (не короче 10 символов)").fill(owner.password);
  await page.getByLabel("Пароль ещё раз").fill(owner.password);
  await page.getByRole("button", { name: "Зарегистрировать" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByTestId("user-bar")).toContainText(`Мебель ${stamp} · Айгерим (Владелец)`);
  await expect(page.getByTestId("projects-empty")).toBeVisible();

  // Another company's project is not found, in the page and in the API.
  expect((await page.request.get(`/api/projects/${foreignId}`)).status()).toBe(404);
  expect((await page.request.delete(`/api/projects/${foreignId}`)).status()).toBe(404);
  await page.goto(`/projects/${foreignId}`);
  await expect(page.getByText("This page could not be found.").or(page.getByText("не найден"))).toBeVisible();

  // The owner adds a designer.
  await page.goto("/team");
  const add = page.getByTestId("add-user");
  await add.getByLabel("Имя").fill("Дизайнер");
  await add.getByLabel("Почта").fill(designer.email);
  await add.locator("select[name=role]").selectOption("DESIGNER");
  await add.getByLabel(/Начальный пароль/).fill(designer.password);
  await add.getByRole("button", { name: "Добавить" }).click();
  await expect(page.getByTestId(`user-${designer.email}`)).toBeVisible();

  // The designer signs in: projects yes, production changes and the team page no.
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const d = await ctx.newPage();
  await d.goto("/login");
  await d.getByLabel("Почта").fill(designer.email);
  await d.getByLabel("Пароль").fill(designer.password);
  await d.getByRole("button", { name: "Войти" }).click();
  await expect(d).toHaveURL(/\/projects$/);
  await expect(d.getByTestId("user-bar")).toContainText("(Дизайнер)");
  await expect(d.getByTestId("link-team")).toHaveCount(0);
  expect((await d.request.put("/api/production-settings", { data: {} })).status()).toBe(403);
  expect((await d.request.post("/api/catalog/materials", { data: {} })).status()).toBe(403);
  expect((await d.request.get("/api/users")).status()).toBe(403);
  await d.goto("/production");
  await expect(d.getByTestId("read-only")).toBeVisible();
  await d.goto("/team");
  await expect(d.getByTestId("team-forbidden")).toBeVisible();

  // The owner switches the designer off: their session stops working at once.
  await page.getByTestId(`user-${designer.email}`).getByRole("checkbox").click();
  await expect(page.getByTestId("team-message")).toHaveText("Доступ отключён");
  expect((await d.request.get("/api/projects")).status()).toBe(401);

  // An owner cannot remove their own rights.
  const self = page.getByTestId(`user-${owner.email}`);
  await self.getByRole("combobox").selectOption("DESIGNER");
  await expect(page.getByTestId("team-message")).toHaveText("Нельзя снять права владельца или отключить самого себя");

  // Sign out.
  await page.goto("/account");
  await page.getByTestId("logout").click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/projects")).status()).toBe(401);

  await ctx.close();
  expect((await other.delete(`/api/projects/${foreignId}`)).status()).toBe(204);
  await other.dispose();
});
