import { expect, test } from "@playwright/test";

// The editor needs a database; CI runs these with E2E_EXPECT_DATABASE=1.
test.skip(process.env.E2E_EXPECT_DATABASE !== "1", "requires a database");

test("create a project, place a module, edit, undo, snap, save and reload", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E кухня");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;

  const canvas = page.getByTestId("plan-canvas");
  await expect(canvas.locator("canvas").first()).toBeVisible();
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  // Side panels fit their width: long module names are truncated, not scrolled sideways.
  const overflow = await page
    .locator("aside")
    .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
  expect(overflow.every((px) => px <= 0)).toBe(true);

  // New modules are placed along the first wall, back to the wall, side by side.
  await page.getByTestId("add-base-door").click();
  await expect(page.getByTestId("prop-width")).toHaveValue("600");
  await expect(page.getByTestId("prop-y")).toHaveValue("280");
  await expect(page.getByTestId("save-status")).toHaveText("Есть несохранённые изменения");

  // Edit the width, then undo and redo it.
  await page.getByTestId("prop-width").fill("800");
  await page.getByTestId("prop-width").press("Enter");
  await expect(page.getByTestId("prop-width")).toHaveValue("800");
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("prop-width")).toHaveValue("600");
  await page.keyboard.press("Control+Shift+z");
  await expect(page.getByTestId("prop-width")).toHaveValue("800");

  // Screen position of a plan point (mm) after the initial "fit" of the 3000 × 2500 room.
  const box = (await canvas.boundingBox())!;
  const scale = Math.min((box.width - 120) / 3200, (box.height - 120) / 2700);
  const screen = (x: number, y: number) => ({
    x: box.x + box.width / 2 + (x - 1500) * scale,
    y: box.y + box.height / 2 + (y - 1250) * scale,
  });
  async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
    const a = screen(from.x, from.y);
    const b = screen(to.x, to.y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
  }

  // The 800 mm module is centred at (400, 280). Pull it into the room…
  await drag({ x: 400, y: 280 }, { x: 1500, y: 1250 });
  await expect(page.getByTestId("prop-y")).not.toHaveValue("280");
  // …and back near the top wall: it snaps flush to it (centre y = depth / 2).
  await drag({ x: 1500, y: 1250 }, { x: 1520, y: 300 });
  await expect(page.getByTestId("prop-y")).toHaveValue("280");
  await expect(page.getByTestId("prop-rotation")).toHaveValue("0");
  await expect(page.getByTestId("issues-none")).toBeVisible();

  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  await page.reload();
  await expect(canvas.locator("canvas").first()).toBeVisible();
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await page.keyboard.press("Control+a");
  await expect(page.getByTestId("prop-width")).toHaveValue("800");
  await expect(page.getByTestId("prop-y")).toHaveValue("280");

  expect(errors).toEqual([]);
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("a stale save is refused instead of overwriting newer work", async ({ request }) => {
  const created = await request.post("/api/projects", {
    data: { name: "E2E конфликт", template: { type: "rectangle", width: 3000, depth: 2500 } },
  });
  expect(created.status()).toBe(201);
  const { project } = await created.json();
  const { project: full } = await (await request.get(`/api/projects/${project.id}`)).json();
  const save = (base: string) =>
    request.put(`/api/projects/${project.id}`, { data: { document: full.document, baseUpdatedAt: base } });
  expect((await save(full.updatedAt)).status()).toBe(200);
  expect((await save(full.updatedAt)).status()).toBe(409);
  expect((await request.delete(`/api/projects/${project.id}`)).status()).toBe(204);
});

test("configure cabinets from the catalogue and keep the settings after reload", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E каталог");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  // Project default finish for fronts.
  await page.getByTestId("project-front-finish").selectOption("graphite");

  // A drawer unit: only drawers are offered, so there is no front selector.
  await page.getByTestId("add-base-drawers").click();
  await expect(page.getByTestId("prop-front")).toHaveCount(0);
  await expect(page.getByTestId("prop-drawers")).toHaveValue("3");
  await page.getByTestId("prop-drawers").fill("4");
  await page.getByTestId("prop-drawers").press("Enter");
  await page.getByTestId("prop-drawers").fill("9");
  await page.getByTestId("prop-drawers").press("Enter");
  await expect(page.getByText("Целое число от 0 до 6")).toBeVisible();
  await page.getByTestId("prop-drawers").press("Escape");

  // A door unit: switch to two doors and an own front finish.
  await page.getByTestId("add-base-door").click();
  await expect(page.getByTestId("prop-front")).toHaveValue("door-left");
  await page.getByTestId("prop-front").selectOption("double-door");
  await page.getByTestId("prop-front-finish").selectOption("oak");
  await page.getByTestId("prop-shelves").fill("2");
  await page.getByTestId("prop-shelves").press("Enter");

  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  const { project } = await (await request.get(`/api/projects/${id}`)).json();
  expect(project.document.finishes.front).toBe("graphite");
  const [drawers, doors] = project.document.items;
  expect(drawers).toMatchObject({ catalogId: "base-drawers", config: { front: "drawers", drawerCount: 4 } });
  expect(doors).toMatchObject({ catalogId: "base-door", config: { front: "double-door", shelves: 2, frontFinish: "oak" } });

  await page.reload();
  await expect(page.getByTestId("plan-canvas").locator("canvas").first()).toBeVisible();
  await expect(page.getByTestId("project-front-finish")).toHaveValue("graphite");

  expect(errors).toEqual([]);
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("3D view shows the same project and selects cabinets by click", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E 3D");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  // A pantry in the middle of the 3000 × 2500 room: the 3D camera looks at the room centre.
  await page.getByTestId("add-tall-pantry").click();
  await page.getByLabel("X центра").fill("1500");
  await page.getByLabel("X центра").press("Enter");
  await page.getByTestId("prop-y").fill("1250");
  await page.getByTestId("prop-y").press("Enter");
  await page.getByTestId("add-base-drawers").click();

  await page.getByTestId("view-3d").click();
  const scene = page.getByTestId("scene-3d");
  await expect(scene.locator("canvas")).toBeVisible();
  await expect(scene).toHaveAttribute("data-items", "2");
  // The plan is hidden in 3D-only mode; editing still works from the panels.
  await expect(page.getByTestId("plan-canvas")).toHaveCount(0);
  await expect(page.getByTestId("prop-drawers")).toHaveValue("3");

  // Clicking empty space clears the selection; clicking the pantry selects it.
  const box = (await scene.boundingBox())!;
  // The WebGL scene starts handling pointer events after its first frames;
  // under load that can be later than the canvas appearing, so retry the click.
  await expect(async () => {
    await page.mouse.click(box.x + 10, box.y + box.height - 10);
    await expect(page.getByTestId("cabinet-fields")).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await expect(async () => {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId("prop-front")).toHaveValue("door-left", { timeout: 1000 });
  }).toPass();
  await expect(page.getByLabel("X центра")).toHaveValue("1500");

  // Both views side by side.
  await page.getByTestId("view-split").click();
  await expect(page.getByTestId("plan-canvas").locator("canvas").first()).toBeVisible();
  await expect(scene.locator("canvas")).toBeVisible();

  expect(errors).toEqual([]);
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("the room width and depth can be changed after creation", async ({ page, request }) => {
  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E размеры");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;

  const width = page.getByTestId("room-wall-0");
  const depth = page.getByTestId("room-wall-1");
  await expect(width).toHaveValue("3000");
  await expect(depth).toHaveValue("2500");
  await width.fill("3600");
  await width.press("Enter");
  await depth.fill("2800");
  await depth.press("Enter");
  await expect(width).toHaveValue("3600");
  await expect(depth).toHaveValue("2800");

  // An impossible size is refused with a message and nothing changes.
  await width.fill("0");
  await width.press("Enter");
  await expect(page.getByTestId("room-size")).toContainText("больше 0");

  await page.keyboard.press("Escape");
  await page.getByTestId("save").click();
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");
  await page.reload();
  await expect(page.getByTestId("room-wall-0")).toHaveValue("3600");
  await expect(page.getByTestId("room-wall-1")).toHaveValue("2800");
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("a new project gets the chosen room size and kitchen furniture", async ({ page, request }) => {
  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E угловая");
  await page.getByLabel("Ширина комнаты").fill("3600");
  await page.getByLabel("Глубина комнаты").fill("3000");
  await page.getByTestId("kitchen-layout-corner").click();
  await expect(page.getByTestId("room-preview")).toBeVisible();
  await expect(page.getByTestId("new-project-summary")).toContainText("Нижних шкафов");

  // Impossible sizes are explained before anything is sent.
  await page.getByLabel("Ширина комнаты").fill("100");
  await expect(page.getByTestId("new-project-error")).toContainText("Не меньше 500 мм");
  await expect(page.getByTestId("create-project-submit")).toBeDisabled();
  await page.getByLabel("Ширина комнаты").fill("3600");

  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByTestId("issues-none")).toBeVisible();
  await expect(page.getByTestId("room-wall-0")).toHaveValue("3600");
  await expect(page.getByTestId("room-wall-1")).toHaveValue("3000");

  const { project } = await (await request.get(`/api/projects/${id}`)).json();
  const kinds = project.document.items.map((i: { kind: string }) => i.kind);
  expect(kinds).toContain("base");
  expect(kinds).toContain("wall");
  expect(kinds).toContain("appliance");
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("changes are saved automatically", async ({ page, request }) => {
  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E автосохранение");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;

  await page.getByTestId("room-wall-0").fill("3300");
  await page.getByTestId("room-wall-0").press("Enter");
  await expect(page.getByTestId("save-status")).toHaveText("Есть несохранённые изменения");
  // No save button pressed: the editor saves by itself a few seconds later.
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено", { timeout: 10_000 });
  await page.reload();
  await expect(page.getByTestId("room-wall-0")).toHaveValue("3300");
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});
