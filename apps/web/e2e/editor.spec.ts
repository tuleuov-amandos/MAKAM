import { readFileSync } from "node:fs";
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
  await expect(page.getByTestId("issues-chip")).toHaveText("✓ Проблем нет");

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
  await page.getByTestId("rail-kitchen").click();
  await page.getByTestId("project-front-finish-graphite").click();
  await page.getByTestId("rail-modules").click();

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
  await page.getByTestId("prop-front-finish-oak").click();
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
  await page.getByTestId("rail-kitchen").click();
  await expect(page.getByTestId("project-front-finish")).toHaveAttribute("data-value", "graphite");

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
    await page.mouse.click(box.x + 10, box.y + 10);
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

  await page.getByTestId("rail-room").click();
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
  await page.getByTestId("rail-room").click();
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
  await expect(page.getByTestId("issues-chip")).toHaveText("✓ Проблем нет");
  await page.getByTestId("rail-room").click();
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

  await page.getByTestId("rail-room").click();
  await page.getByTestId("room-wall-0").fill("3300");
  await page.getByTestId("room-wall-0").press("Enter");
  await expect(page.getByTestId("save-status")).toHaveText("Есть несохранённые изменения");
  // No save button pressed: the editor saves by itself a few seconds later.
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено", { timeout: 10_000 });
  await page.reload();
  await page.getByTestId("rail-room").click();
  await expect(page.getByTestId("room-wall-0")).toHaveValue("3300");
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("corner cabinets, countertop, plinth and cornice", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E угол и столешница");
  await page.getByLabel("Ширина комнаты").fill("3600");
  await page.getByLabel("Глубина комнаты").fill("3000");
  await page.getByTestId("kitchen-layout-corner").click();
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByTestId("issues-chip")).toHaveText("✓ Проблем нет");

  // The corner of the layout holds blind corner cabinets.
  let { project } = await (await request.get(`/api/projects/${id}`)).json();
  const corner = project.document.items.find((i: { catalogId: string }) => i.catalogId === "base-corner");
  expect(corner.config.blind).toEqual({ side: "left", width: 600 });

  // Countertop and plinth are on by default, the cornice is off.
  await page.getByTestId("view-split").click();
  const scene = page.getByTestId("scene-3d");
  await expect(scene).toHaveAttribute("data-parts", /countertop.*plinth|plinth.*countertop/);
  await expect(scene).not.toHaveAttribute("data-parts", /cornice/);
  await page.getByTestId("rail-kitchen").click();
  await page.getByLabel("Карниз на верхних шкафах").check();
  await expect(scene).toHaveAttribute("data-parts", /cornice/);
  await page.getByLabel("Столешница").uncheck();
  await expect(scene).not.toHaveAttribute("data-parts", /countertop/);
  await page.getByLabel("Цоколь").uncheck();
  await page.getByLabel("Отступ цоколя от фасадов").waitFor({ state: "detached" });
  await page.getByLabel("Цоколь").check();
  await page.getByLabel("Отступ цоколя от фасадов").fill("70");
  await page.getByLabel("Отступ цоколя от фасадов").press("Enter");

  // A corner cabinet from the palette: blind part on the left, switched to the right.
  await page.getByTestId("rail-modules").click();
  await page.getByTestId("add-base-corner").click();
  await expect(page.getByTestId("prop-blind-side")).toHaveAttribute("data-value", "left");
  await expect(page.getByTestId("prop-blind-width")).toHaveValue("600");
  await page.getByTestId("prop-blind-side-right").click();
  await page.getByTestId("prop-blind-width").fill("1000");
  await page.getByTestId("prop-blind-width").press("Enter");
  await expect(page.getByText("Целое число от 1 до 999 мм")).toBeVisible();
  await page.getByTestId("prop-blind-width").fill("500");
  await page.getByTestId("prop-blind-width").press("Enter");

  await page.keyboard.press("Control+s");
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");
  ({ project } = await (await request.get(`/api/projects/${id}`)).json());
  expect(project.document.kitchen).toMatchObject({
    countertop: { enabled: false },
    plinth: { enabled: true, setback: 70 },
    cornice: { enabled: true },
  });
  expect(project.document.items.at(-1).config.blind).toEqual({ side: "right", width: 500 });

  expect(errors).toEqual([]);
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("a cabinet can be dragged in the 3D view", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "On touch screens a drag in 3D turns the camera");
  await page.goto("/projects");
  await page.getByLabel("Название").fill("E2E 3D перетаскивание");
  await page.getByTestId("create-project-submit").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()!;
  await expect(page.getByTestId("save-status")).toHaveText("Сохранено");

  await page.getByTestId("add-tall-pantry").click();
  await page.getByLabel("X центра").fill("1500");
  await page.getByLabel("X центра").press("Enter");
  await page.getByTestId("prop-y").fill("1250");
  await page.getByTestId("prop-y").press("Enter");

  await page.getByTestId("view-3d").click();
  const scene = page.getByTestId("scene-3d");
  await expect(scene.locator("canvas")).toBeVisible();
  const box = (await scene.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Wait until the scene handles pointer events: clicking the pantry selects it.
  await expect(async () => {
    await page.mouse.click(box.x + 10, box.y + 10);
    await expect(page.getByTestId("cabinet-fields")).toHaveCount(0, { timeout: 1000 });
    await page.mouse.click(cx, cy);
    await expect(page.getByTestId("cabinet-fields")).toHaveCount(1, { timeout: 1000 });
  }).toPass();
  // Drag the pantry to the left.
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy, { steps: 6 });
  await page.mouse.move(cx - 120, cy, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Number(await page.getByLabel("X центра").inputValue())).toBeLessThan(1400);
  // One drag is one undo step.
  await page.keyboard.press("Control+z");
  await expect(page.getByLabel("X центра")).toHaveValue("1500");
  expect((await request.delete(`/api/projects/${id}`)).status()).toBe(204);
});

test("production settings, then the parts list of a project with a correction", async ({ page, request, browserName, isMobile }) => {
  // Production settings are one shared record: run this in one browser only.
  test.skip(browserName !== "chromium" || isMobile, "shared settings record");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const tag = `E2E ${Date.now()}`;
  const post = async (catalogue: string, data: object) => {
    const res = await request.post(`/api/catalog/${catalogue}`, { data });
    expect(res.status()).toBe(201);
    return (await res.json()).entry;
  };
  // Catalogue entries for this test (test input, not real production data).
  const sheet = { sheetLength: 2800, sheetWidth: 2070 };
  const ldsp = await post("materials", { name: `${tag} ЛДСП`, kind: "chipboard", thickness: 16, ...sheet });
  await post("materials", { name: `${tag} ХДФ`, kind: "hdf", thickness: 3, ...sheet });
  await post("materials", { name: `${tag} МДФ`, kind: "mdf", thickness: 18, ...sheet, grain: true });
  await post("materials", { name: `${tag} Столешница`, kind: "worktop", thickness: 38, sheetLength: 3050, sheetWidth: 600 });
  await post("edge-bands", { name: `${tag} ПВХ 2`, thicknessTenthMm: 20, width: 22 });
  for (const [kind, name] of [
    ["hinge", "Петля"],
    ["slide", "Направляющие"],
    ["leg", "Опора"],
    ["shelf-support", "Полкодержатель"],
    ["lift", "Подъёмник"],
  ]) {
    await post("hardware", { name: `${tag} ${name}`, kind, unit: "шт" });
  }

  await page.goto("/production");
  // A new catalogue entry through the form.
  await page.getByLabel("Название").first().fill(`${tag} ЛДСП белая`);
  await page.locator("#materials-thickness").fill("16");
  await page.getByTestId("add-materials").click();
  await expect(page.getByTestId("catalogue-materials")).toContainText(`${tag} ЛДСП белая`);

  const pick = (id: string, label: string) => page.locator(`[id="s-${id}"]`).selectOption({ label });
  await pick("materials.carcass", `${tag} ЛДСП (16 мм)`);
  await pick("materials.back", `${tag} ХДФ (3 мм)`);
  await pick("materials.front", `${tag} МДФ (18 мм)`);
  await pick("materials.drawerBox", `${tag} ЛДСП (16 мм)`);
  await pick("materials.drawerBottom", `${tag} ХДФ (3 мм)`);
  await pick("materials.worktop", `${tag} Столешница (38 мм)`);
  await pick("materials.plinth", `${tag} ЛДСП (16 мм)`);
  await pick("edges.visible", `${tag} ПВХ 2`);
  await pick("edges.hidden", "Без кромки");
  await pick("edges.front", `${tag} ПВХ 2`);
  await pick("hardware.hinge", `${tag} Петля`);
  await pick("hardware.slide", `${tag} Направляющие`);
  await pick("hardware.leg", `${tag} Опора`);
  await pick("hardware.shelfSupport", `${tag} Полкодержатель`);
  await pick("hardware.handle", "Не входит в заказ");
  await pick("hardware.lift", `${tag} Подъёмник`);
  await page.locator("#s-assembly").selectOption("between-sides");
  await page.locator("#s-baseTop").selectOption("rails");
  await page.locator("#s-back").selectOption("overlay");
  const numbers: Record<string, string> = {
    "baseTop.railWidth": "100",
    "back.inset": "2",
    "back.grooveDepth": "8",
    "back.grooveClearance": "2",
    frontGap: "4",
    "shelf.depthSetback": "20",
    "shelf.widthClearance": "2",
    "shelf.supportsPerShelf": "4",
    "drawer.rearClearance": "10",
    "drawer.sideClearance": "26",
    "drawer.heightReduction": "60",
    "legs.count": "4",
    "legs.wideFrom": "1000",
    "legs.wideCount": "6",
    "plinth.floorClearance": "2",
  };
  for (const [path, v] of Object.entries(numbers)) await page.locator(`[id="s-${path}"]`).fill(v);
  // A missing value is explained instead of saved.
  await page.locator('[id="s-edgeAllowance"]').fill("");
  await page.getByTestId("save-production-settings").click();
  await expect(page.getByTestId("production-settings-message")).toContainText("Запас кромки");
  await page.locator('[id="s-edgeAllowance"]').fill("30");
  await page.locator("#s-hinges").fill("900:2, 1600:3, 2200:4");
  await page.locator("#s-slides").fill("300, 350, 400, 450, 500");
  await page.locator('[id="s-cutting.kerf"]').fill("4");
  await page.locator('[id="s-cutting.trim"]').fill("10");
  await page.getByTestId("save-production-settings").click();
  await expect(page.getByTestId("production-settings-message")).toHaveText("Сохранено");

  // A straight kitchen 3000 × 2500, then its calculation from the editor.
  const created = await request.post("/api/projects", {
    data: { name: `${tag} расчёт`, template: { type: "rectangle", width: 3000, depth: 2500 }, kitchen: "straight" },
  });
  const { project: summary } = await created.json();
  const { project } = await (await request.get(`/api/projects/${summary.id}`)).json();
  await page.goto(`/projects/${project.id}`);
  await page.getByTestId("open-calculation").click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.id}/calculation$`));
  await expect(page.getByTestId("summary-materials")).toContainText(`${tag} ЛДСП`);
  // Control example: the countertop over the 2400 mm base run is 2400 × (560 + 40).
  const worktop = page.getByTestId("part-worktop:1");
  await expect(worktop.getByLabel("Длина")).toHaveValue("2400");
  await expect(worktop.getByLabel("Ширина")).toHaveValue("600");
  // The sink cabinet (800): two doors ⌊(800 − 8) / 2⌋ = 396 wide, 720 − 4 = 716 high.
  const sink = project.document.items.find((i: { catalogId: string }) => i.catalogId === "base-sink");
  const front = page.getByTestId(`part-${sink.id}:front`);
  await expect(front.getByLabel("Длина")).toHaveValue("716");
  await expect(front.getByLabel("Ширина")).toHaveValue("396");
  await expect(front.getByLabel("Количество")).toHaveValue("2");
  await expect(page.getByTestId("summary-hardware")).toContainText(`${tag} Направляющие 500 мм`);

  // The technologist cuts the countertop in two pieces of 1200.
  await worktop.getByLabel("Длина").fill("1200");
  await worktop.getByLabel("Длина").press("Enter");
  await worktop.getByLabel("Количество").fill("2");
  await worktop.getByLabel("Количество").press("Enter");
  await expect(worktop).toContainText("исправлено");
  await page.getByTestId("save-calculation").click();
  await expect(page.getByTestId("calculation-status")).toHaveText("Сохранено");
  await page.reload();
  await expect(page.getByTestId("part-worktop:1").getByLabel("Длина")).toHaveValue("1200");
  await expect(page.getByTestId("part-worktop:1").getByLabel("Количество")).toHaveValue("2");

  // Cutting: every material has a layout. The 2400 × 600 countertop does not fit a 3050 × 600 sheet
  // once 10 mm is trimmed from each edge (580 left), and this is reported.
  await expect(page.getByTestId(`cutting-${ldsp.id}`).getByTestId("cutting-summary")).toContainText("листов:");
  await expect(page.getByTestId("cutting")).toContainText("Не помещаются на лист");

  // A price list with one price: the cost counts it and lists the rest as missing.
  const priceRes = await request.post("/api/price-lists", { data: { name: `${tag} прайс` } });
  const { priceList } = await priceRes.json();
  await page.goto("/production/prices");
  await page.locator("#price-list").selectOption(priceList.id);
  await page.getByLabel(`${tag} ЛДСП: цена за лист`).fill("25000");
  await page.getByLabel("Коэффициент").fill("2,5");
  // Materials of the quick estimate by area: carcass, fronts, backs and the waste share.
  await page.locator("#estimate-carcass").selectOption({ label: `${tag} ЛДСП` });
  await page.locator("#estimate-front").selectOption({ label: `${tag} МДФ` });
  await page.locator("#estimate-back").selectOption({ label: `${tag} ХДФ` });
  await page.locator("#estimate-waste").fill("20");
  // Makam's tariffs from the price file of the earlier calculator (cost = price × 0.4).
  const legacy = {
    margin: 0.6,
    roundTo: 1000,
    kitchen: {
      materials: { painted: { name: "МДФ в краске", perM: 116000, tallPerM2: 52000, sidePanel: 34000 } },
      milling: {},
      backlight: { firstM: 12000, nextM: 6000, powerBlock: 12000 },
      extras: [{ id: "aventos", name: "Aventos HF", unit: "шт.", price: 150000 }],
    },
  };
  await page.getByTestId("tariff-import").setInputFiles({ name: "prices.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(legacy)) });
  await expect(page.getByLabel("МДФ в краске: за пог. м")).toHaveValue("290000");
  await page.getByTestId("save-prices").click();
  await expect(page.getByTestId("prices-message")).toHaveText("Сохранено");
  // The first list is active by itself; make sure this one is, whatever else the database holds.
  expect((await request.patch(`/api/price-lists/${priceList.id}`, { data: { active: true } })).ok()).toBe(true);

  const nbsp = (n: number) => n.toLocaleString("ru-RU");
  // The quick price in the editor: running metres of the lower cabinets × 290 000, tall fronts × 130 000 per m².
  await page.goto(`/projects/${project.id}`);
  // The materials of the design by area, live: sheets of ЛДСП priced, МДФ and ХДФ without a price.
  await page.getByTestId("rail-materials").click();
  await expect(page.getByTestId("materials-sheets")).toContainText(`${tag} ЛДСП`);
  await expect(page.getByTestId("materials-price")).toContainText(`${tag} МДФ`);
  // This project's own choice: fronts of ЛДСП instead of the price list's МДФ.
  await page.getByTestId("estimate-front").selectOption({ label: `${tag} ЛДСП` });
  await expect(page.getByTestId("materials-sheets")).not.toContainText(`${tag} МДФ`);
  await page.getByTestId("estimate-front").selectOption({ value: "" });
  await page.getByTestId("rail-price").click();
  await page.getByTestId("quote-material-painted").click();
  type Item = { kind: string; width: number; height: number };
  const items = project.document.items as Item[];
  const run = items.filter((i) => i.kind === "base").reduce((s, i) => s + i.width, 0);
  const tallArea = items.filter((i) => i.kind === "tall").reduce((s, i) => s + (i.width * i.height) / 1e6, 0);
  const quote = (extra: number) => Math.round((Math.round((run / 1000) * 290000) + Math.round(tallArea * 130000) + extra) / 1000) * 1000;
  await expect(page.getByTestId("quote-total")).toHaveText(`${nbsp(quote(0))} ₸`);
  await page.getByTestId("quote-sides-2").click();
  await expect(page.getByTestId("quote-total")).toHaveText(`${nbsp(quote(85000))} ₸`);
  await page.goto(`/projects/${project.id}/calculation`);
  await expect(page.getByTestId("cost-missing")).toContainText(`${tag} МДФ`);
  const sheets = Number((await page.getByTestId(`cutting-${ldsp.id}`).getByTestId("cutting-summary").innerText()).match(/листов: (\d+)/)![1]);
  const cost = 25000 * sheets;
  await expect(page.getByTestId("cost-total")).toHaveText(nbsp(cost));
  // Price = materials × 2.5; work, services and delivery are the difference.
  await expect(page.getByTestId("price-total")).toHaveText(nbsp(Math.round(cost * 2.5)));
  await expect(page.getByTestId("work-total")).toHaveText(nbsp(Math.round(cost * 2.5) - cost));

  // Export: Excel (a ZIP container) and CSV of the parts list.
  const [xlsx] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-xlsx").click()]);
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
  const xlsxBytes = readFileSync((await xlsx.path())!);
  expect(xlsxBytes.subarray(0, 2).toString()).toBe("PK");
  expect(xlsxBytes.toString("utf8")).toContain("Себестоимость");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
  const csvText = readFileSync((await csv.path())!, "utf8");
  expect(csvText.startsWith("\uFEFF№;Шкаф;Деталь;Материал;Длина, мм;Ширина, мм;Кол-во")).toBe(true);
  expect(csvText).toContain(`${tag} ЛДСП`);

  // Archive this test's carcass material: the calculation explains it is gone.
  await request.patch(`/api/catalog/materials/${ldsp.id}`, { data: { archived: true } });
  await page.reload();
  await expect(page.getByTestId("calculation-unavailable")).toContainText("Не найден материал корпуса");

  expect(errors).toEqual([]);
  expect((await request.delete(`/api/projects/${project.id}`)).status()).toBe(204);
});

test("export the plan and 3D as PNG, the project as JSON, and import it back", async ({ page, request }) => {
  const created = await request.post("/api/projects", {
    data: { name: "E2E экспорт", template: { type: "rectangle", width: 3600, depth: 3000 }, kitchen: "straight" },
  });
  const id = (await created.json()).project.id as string;
  await page.goto(`/projects/${id}`);
  await expect(page.getByTestId("plan-canvas")).toBeVisible();

  const png = async (item: string) => {
    await page.getByTestId("export-menu").locator("summary").click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByTestId(item).click()]);
    const bytes = readFileSync((await d.path())!);
    expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    // WebKit puts "_" for spaces in suggested names.
    return d.suggestedFilename().replace(/_/g, " ");
  };
  expect(await png("export-png-plan")).toBe("E2E экспорт — план.png");
  await page.getByTestId("view-split").click();
  await expect(page.getByTestId("scene-3d")).toBeVisible();
  expect(await png("export-png-3d")).toBe("E2E экспорт — 3D.png");

  await page.getByTestId("export-menu").locator("summary").click();
  const [json] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-json").click()]);
  const file = JSON.parse(readFileSync((await json.path())!, "utf8"));
  expect(file).toMatchObject({ format: "makam-project", name: "E2E экспорт" });

  // Import creates a new project with the same document.
  await page.goto("/projects");
  await page.getByTestId("import-project-file").setInputFiles({ name: "p.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const copy = page.url().split("/").pop()!;
  expect(copy).not.toBe(id);
  const { project } = await (await request.get(`/api/projects/${copy}`)).json();
  expect(project.document.items).toEqual(file.document.items);

  // Not a project file: explained, nothing created.
  await page.goto("/projects");
  await page.getByTestId("import-project-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"a":1}') });
  await expect(page.getByTestId("import-project-error")).toHaveText("Это не файл проекта MAKAM");

  for (const p of [id, copy]) expect((await request.delete(`/api/projects/${p}`)).status()).toBe(204);
});

test("materials with sheet prices from a table", async ({ page, request, browserName, isMobile }) => {
  // Writes to the company's active price list: run in one browser only.
  test.skip(browserName !== "chromium" || isMobile, "shared price list");
  const tag = `E2E импорт ${Date.now()}`;
  const csv = `Тип;Название;Производитель;Артикул;Длина;Ширина;Толщина;Цена;Текстура\r\nЛДСП;${tag} Дуб;Ультрадекор;${tag}-1;2800;2070;16;19 400;да\r\nСтекло;плохая;;;;;16;;\r\n`;
  await page.goto("/production");
  await page.getByTestId("material-import").locator("summary").click();
  await page.getByTestId("material-import-file").setInputFiles({ name: "m.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByTestId("material-import-errors")).toContainText("Строка 3");
  await page.getByTestId("material-import-submit").click();
  await expect(page.getByTestId("material-import-result")).toContainText("Добавлено: 1, обновлено: 0. Цены за лист (1)");
  // The same article again updates the material instead of adding a second one.
  const again = await request.post("/api/catalog/materials-import", { data: { text: csv.replace("19 400", "20 000") } });
  expect(await again.json()).toMatchObject({ created: 0, updated: 1, priced: 1 });
  const { entries } = await (await request.get("/api/catalog/materials")).json();
  const m = entries.find((e: { article: string | null }) => e.article === `${tag}-1`);
  expect(m).toMatchObject({ kind: "chipboard", thickness: 16, sheetLength: 2800, sheetWidth: 2070, grain: true, supplier: "Ультрадекор" });
  const lists = (await (await request.get("/api/price-lists")).json()).priceLists as { active: boolean; prices: { materials: Record<string, { perSheet: number }> } }[];
  expect(lists.find((l) => l.active)!.prices.materials[m.id]!.perSheet).toBe(20000);
  expect((await request.patch(`/api/catalog/materials/${m.id}`, { data: { archived: true } })).ok()).toBe(true);
});
