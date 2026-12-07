import { applyKitchenLayout, cabinetFromType, cabinetType } from "@makam/cabinet-library";
import {
  createEmptyProject,
  createRoom,
  rectangleRoom,
  type CabinetConfig,
  type PlacedItem,
  type ProjectDocument,
} from "@makam/domain";
import { describe, expect, it } from "vitest";
import { cabinetParts, hingeCount } from "./cabinet";
import { calculateProject } from "./calculate";
import { cuttingPlan, cutSize, projectQuantities } from "./cutting";
import type { Catalogue, ProductionSettings } from "./settings";

/**
 * Control examples. The settings below are TEST INPUT chosen to make the
 * arithmetic easy to follow (16 mm carcass, 3 mm overlay back, 18 mm fronts,
 * 4 mm front gap…). They are not defaults: real values are entered by the
 * technologist.
 */
const catalogue: Catalogue = {
  materials: [
    { id: "ldsp16", name: "ЛДСП 16", thickness: 16, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "hdf3", name: "ХДФ 3", thickness: 3, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "mdf18", name: "МДФ 18", thickness: 18, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "top38", name: "Столешница 38", thickness: 38, sheetLength: 2800, sheetWidth: 2070, grain: false },
  ],
  edgeBands: [
    { id: "pvc2", name: "ПВХ 2 мм", thicknessTenthMm: 20 },
    { id: "pvc04", name: "ПВХ 0,4 мм", thicknessTenthMm: 4 },
  ],
  hardware: [
    { id: "hinge", name: "Петля", unit: "шт" },
    { id: "slide", name: "Направляющие", unit: "компл" },
    { id: "leg", name: "Опора", unit: "шт" },
    { id: "support", name: "Полкодержатель", unit: "шт" },
    { id: "handle", name: "Ручка", unit: "шт" },
    { id: "lift", name: "Подъёмник", unit: "компл" },
  ],
};

const settings: ProductionSettings = {
  materials: {
    carcass: "ldsp16",
    back: "hdf3",
    front: "mdf18",
    drawerBox: "ldsp16",
    drawerBottom: "hdf3",
    worktop: "top38",
    plinth: "ldsp16",
  },
  edges: { visible: "pvc2", hidden: null, front: "pvc2" },
  hardware: { hinge: "hinge", slide: "slide", leg: "leg", shelfSupport: "support", handle: "handle", lift: "lift" },
  assembly: "between-sides",
  baseTop: { kind: "rails", railWidth: 100 },
  back: { mode: "overlay", inset: 2, grooveDepth: 8, grooveClearance: 2 },
  frontGap: 4,
  shelf: { depthSetback: 20, widthClearance: 2, supportsPerShelf: 4 },
  hinges: [
    { upToHeight: 900, count: 2 },
    { upToHeight: 1600, count: 3 },
    { upToHeight: 2200, count: 4 },
  ],
  drawer: { slideLengths: [300, 350, 400, 450, 500], rearClearance: 10, sideClearance: 26, heightReduction: 60 },
  legs: { count: 4, wideFrom: 1000, wideCount: 6 },
  plinth: { floorClearance: 2 },
  edgeAllowance: 30,
};
const T = { carcass: 16, back: 3, front: 18, drawerBox: 16 };

const cab = (type: string, patch: Partial<PlacedItem> = {}, config: Partial<CabinetConfig> = {}): PlacedItem => {
  const item = cabinetFromType(cabinetType(type)!, { x: 300, y: 280 });
  return { ...item, ...patch, config: { ...item.config!, ...config } };
};
const sizes = (item: PlacedItem, s = settings) =>
  Object.fromEntries(cabinetParts(item, item.config!, s, T).parts.map((p) => [p.role, [p.length, p.width, p.quantity]]));
const hardware = (item: PlacedItem, s = settings) =>
  Object.fromEntries(cabinetParts(item, item.config!, s, T).hardware.map((h) => [h.variant ? `${h.hardware} ${h.variant}` : h.hardware, h.quantity]));
/** A project with just these items; countertop and plinth off unless a test turns them on. */
const doc = (items: PlacedItem[]): ProjectDocument => {
  const d = createEmptyProject();
  return {
    ...d,
    items,
    kitchen: { ...d.kitchen, countertop: { ...d.kitchen.countertop, enabled: false }, plinth: { ...d.kitchen.plinth, enabled: false } },
  };
};

describe("base cabinet 600 × 560 × 720, one door, one shelf (between sides, rails, overlay back)", () => {
  // Dc = 560 − 18 = 542; Ds = 542 − 3 = 539; Wi = 600 − 32 = 568.
  const item = cab("base-door", {}, { front: "door-left", shelves: 1 });
  it("carcass parts", () => {
    expect(sizes(item)).toEqual({
      side: [720, 539, 2],
      bottom: [568, 539, 1],
      rail: [568, 100, 2],
      back: [716, 596, 1], // (720 − 2·2) × (600 − 2·2)
      shelf: [566, 519, 1], // (568 − 2) × (539 − 20)
      front: [716, 596, 1], // (720 − 4) × (600 − 4)
    });
  });
  it("hardware: 2 hinges (door 716 ≤ 900), handle, 4 legs, 4 shelf supports", () => {
    expect(hardware(item)).toEqual({ hinge: 2, handle: 1, leg: 4, shelfSupport: 4 });
  });
});

describe("other cabinet types", () => {
  it("drawers: 3 fronts of ⌊(720 − 3·4) / 3⌋ = 236, boxes on 500 mm runners", () => {
    // Runner: longest ≤ 539 − 10 = 529 → 500. Box width 568 − 26 = 542, height 236 − 60 = 176, ends 542 − 32 = 510.
    const s = sizes(cab("base-drawers"));
    expect(s.front).toEqual([236, 596, 3]);
    expect(s["drawer-side"]).toEqual([500, 176, 6]);
    expect(s["drawer-end"]).toEqual([510, 176, 6]);
    expect(s["drawer-bottom"]).toEqual([542, 500, 3]);
    expect(s.shelf).toBeUndefined();
    expect(hardware(cab("base-drawers"))).toEqual({ handle: 3, "slide 500 мм": 3, leg: 4 });
  });

  it("sink 800, two doors: each ⌊(800 − 2·4) / 2⌋ = 396 wide, 4 hinges", () => {
    const item = cab("base-sink");
    expect(sizes(item).front).toEqual([716, 396, 2]);
    expect(hardware(item).hinge).toBe(4);
  });

  it("wall cabinet 600 × 300 × 720: full top, no legs; two shelves", () => {
    const s = sizes(cab("wall-door"));
    // Ds = 300 − 18 − 3 = 279.
    expect(s.top).toEqual([568, 279, 1]);
    expect(s.rail).toBeUndefined();
    expect(s.shelf).toEqual([566, 259, 2]);
    expect(hardware(cab("wall-door"))).toEqual({ hinge: 2, handle: 1, shelfSupport: 8 });
  });

  it("wall cabinet with a lift-up front: one lift mechanism, no hinges", () => {
    expect(hardware(cab("wall-door", {}, { front: "lift-up" }))).toEqual({ lift: 1, handle: 1, shelfSupport: 8 });
  });

  it("tall pantry 600 × 560 × 2100: door 2096 → 4 hinges", () => {
    expect(sizes(cab("tall-pantry")).front).toEqual([2096, 596, 1]);
    expect(hardware(cab("tall-pantry")).hinge).toBe(4);
  });

  it("blind corner 1000 with 600 blind: one door (1000 − 600) − 4 = 396 wide, 6 legs (≥ 1000)", () => {
    const item = cab("base-corner");
    expect(sizes(item).front).toEqual([716, 396, 1]);
    expect(sizes(item).bottom).toEqual([968, 539, 1]);
    expect(hardware(item).leg).toBe(6);
  });

  it("open cabinet: no fronts, no hinges, no handles", () => {
    const item = cab("base-door", {}, { front: "open", shelves: 2 });
    expect(sizes(item).front).toBeUndefined();
    expect(hardware(item)).toEqual({ leg: 4, shelfSupport: 8 });
  });
});

describe("construction settings", () => {
  it("sides on the bottom with a full top: sides 720 − 2·16 = 688, bottom and top 600 wide", () => {
    const s = { ...settings, assembly: "sides-on-bottom" as const, baseTop: { kind: "full" as const, railWidth: 100 } };
    expect(sizes(cab("base-door"), s)).toMatchObject({ side: [688, 539, 2], bottom: [600, 539, 1], top: [600, 539, 1] });
  });

  it("sides on the bottom with rails: sides 720 − 16 = 704, rails between the sides", () => {
    const s = { ...settings, assembly: "sides-on-bottom" as const };
    expect(sizes(cab("base-door"), s)).toMatchObject({ side: [704, 539, 2], rail: [568, 100, 2] });
  });

  it("back in a groove: sides keep the full carcass depth; back = inner + 2·8 − 2", () => {
    const s = { ...settings, back: { ...settings.back, mode: "groove" as const } };
    // Ds = 542; Hi = 688, Wi = 568 → 702 × 582.
    expect(sizes(cab("base-door"), s)).toMatchObject({ side: [720, 542, 2], back: [702, 582, 1] });
  });

  it("hinges by door height; a door taller than every rule is a problem", () => {
    expect(hingeCount(settings, 900)).toBe(2);
    expect(hingeCount(settings, 901)).toBe(3);
    expect(hingeCount(settings, 2300)).toBeNull();
    const tall = cab("tall-pantry", { height: 2400 });
    expect(cabinetParts(tall, tall.config!, settings, T).problems[0]).toMatch(/Нет правила петель/);
  });

  it("drawers in a shallow cabinet: no runner fits", () => {
    const item = cab("base-drawers", { depth: 300 });
    expect(cabinetParts(item, item.config!, settings, T).problems[0]).toMatch(/Направляющие не помещаются/);
  });
});

describe("calculateProject", () => {
  it("refuses without complete settings or with unknown catalogue ids", () => {
    expect(calculateProject(doc([]), null, catalogue)).toEqual({ ok: false, missing: [expect.stringMatching(/не заполнены/)] });
    const bad = { ...settings, materials: { ...settings.materials, front: "gone" } };
    expect(calculateProject(doc([]), bad, catalogue)).toEqual({ ok: false, missing: ["Не найден материал фасадов"] });
  });

  it("summary of one base cabinet: areas, edge band and hardware", () => {
    const r = calculateProject(doc([cab("base-door", {}, { shelves: 1 })]), settings, catalogue);
    if (!r.ok) throw new Error(r.missing.join());
    const area = Object.fromEntries(r.calculation.summary.materials.map((m) => [m.materialId, m.area]));
    // Carcass: 2·720·539 + 568·539 + 2·568·100 + 566·519 = 1 489 666 mm² → 1.490 m².
    expect(area).toEqual({ ldsp16: 1.49, hdf3: 0.427, mdf18: 0.427 });
    // Visible band: sides 2·(720+30) + bottom 598 + rails 2·598 + shelf 596 = 3890 mm;
    // fronts: 2·(716+30) + 2·(596+30) = 2744 mm.
    expect(r.calculation.summary.edges).toEqual([{ edgeBandId: "pvc2", name: "ПВХ 2 мм", length: 6.63 }]);
    expect(r.calculation.summary.hardware.map((h) => `${h.name}: ${h.quantity}`)).toEqual([
      "Полкодержатель: 4",
      "Ручка: 1",
      "Петля: 2",
      "Опора: 4",
    ]);
  });

  it("plain boxes are reported; appliances are skipped", () => {
    const box: PlacedItem = { ...cab("base-door"), catalogId: null, config: null };
    const r = calculateProject(doc([box, cab("fridge")]), settings, catalogue);
    if (!r.ok) throw new Error();
    expect(r.calculation.parts).toEqual([]);
    expect(r.calculation.problems.map((p) => p.message)).toEqual([expect.stringMatching(/Габаритный блок/)]);
  });

  it("countertop and plinth of a straight 3000 kitchen: 2400 × 600 and 2400 × (100 − 2)", () => {
    const room = { ...createEmptyProject(), room: createRoom(rectangleRoom(3000, 2500)) };
    const r = calculateProject(applyKitchenLayout(room, "straight").doc, settings, catalogue);
    if (!r.ok) throw new Error();
    const pick = (role: string) => r.calculation.parts.filter((p) => p.role === role).map((p) => [p.length, p.width, p.materialId]);
    expect(pick("worktop")).toEqual([[2400, 600, "top38"]]);
    expect(pick("plinth")).toEqual([[2400, 98, "ldsp16"]]);
  });

  it("applies the technologist's corrections and parts added by hand", () => {
    const item = cab("base-door", {}, { shelves: 1 });
    const d: ProjectDocument = {
      ...doc([item]),
      calculation: {
        overrides: { [`${item.id}:shelf`]: { quantity: 2, width: 500 }, [`${item.id}:rail`]: { excluded: true }, [`${item.id}:leg`]: { quantity: 6 } },
        extraParts: [{ id: "x1", name: "Планка", materialId: "mdf18", length: 720, width: 50, quantity: 1 }],
        extraHardware: [{ id: "h1", hardwareId: "handle", quantity: 2 }],
      },
    };
    const r = calculateProject(d, settings, catalogue);
    if (!r.ok) throw new Error();
    const shelf = r.calculation.parts.find((p) => p.role === "shelf")!;
    expect(shelf).toMatchObject({ length: 566, width: 500, quantity: 2, corrected: true, calculated: { width: 519, quantity: 1 } });
    expect(r.calculation.parts.find((p) => p.role === "rail")!.excluded).toBe(true);
    expect(r.calculation.parts.at(-1)).toMatchObject({ key: "extra:x1", name: "Планка", length: 720 });
    const hw = Object.fromEntries(r.calculation.summary.hardware.map((h) => [h.name, h.quantity]));
    expect(hw).toMatchObject({ Опора: 6, Ручка: 3 });
    // Carcass without rails, with two 566 × 500 shelves: 2·720·539 + 568·539 + 2·566·500 = 1 648 312 → 1.648.
    expect(r.calculation.summary.materials.find((m) => m.materialId === "ldsp16")!.area).toBe(1.648);
  });
});

describe("cutting plan", () => {
  const withCutting = { ...settings, cutting: { kerf: 4, trim: 10, subtractEdgeThickness: true } };
  it("cut size: minus the band thickness on opposite sides (2 mm band → 2 mm per edged side)", () => {
    // A front 716 × 596 edged on all four sides with 2 mm band: 712 × 592.
    const front = { length: 716, width: 596, edges: { length1: "pvc2", length2: "pvc2", width1: "pvc2", width2: "pvc2" } };
    expect(cutSize(front, catalogue, true)).toEqual({ length: 712, width: 592 });
    // A side edged on its front edge only: width 539 → 537, length unchanged.
    const side = { length: 720, width: 539, edges: { length1: "pvc2", length2: null, width1: null, width2: null } };
    expect(cutSize(side, catalogue, true)).toEqual({ length: 720, width: 537 });
    expect(cutSize(side, catalogue, false)).toEqual({ length: 720, width: 539 });
  });

  it("lays out each material on its sheets; quantities for pricing", () => {
    const r = calculateProject(doc([cab("base-door", {}, { shelves: 1 }), cab("base-drawers", { x: 900 })]), withCutting, catalogue);
    if (!r.ok) throw new Error();
    const plan = cuttingPlan(r.calculation, catalogue, withCutting);
    const ldsp = plan.find((p) => p.materialId === "ldsp16")!;
    expect(ldsp.reason).toBeNull();
    expect(ldsp.result!.sheets).toHaveLength(1);
    const pieces = r.calculation.parts.filter((p) => p.materialId === "ldsp16").reduce((a, p) => a + p.quantity, 0);
    expect(ldsp.result!.sheets[0]!.placements).toHaveLength(pieces);
    const q = projectQuantities(r.calculation, plan);
    expect(q.cabinets).toBe(2);
    expect(q.materials.find((m) => m.id === "ldsp16")!.sheets).toBe(1);
    expect(q.hardware.find((h) => h.id === "slide")).toMatchObject({ variant: "500 мм", quantity: 3 });
  });

  it("a material with parts off the layout is priced by area (no sheet count)", () => {
    const small = { ...catalogue, materials: catalogue.materials.map((m) => (m.id === "mdf18" ? { ...m, sheetLength: 500, sheetWidth: 500 } : m)) };
    const r = calculateProject(doc([cab("base-door")]), withCutting, small);
    if (!r.ok) throw new Error();
    const plan = cuttingPlan(r.calculation, small, withCutting);
    expect(plan.find((p) => p.materialId === "mdf18")!.result!.unplaced).toHaveLength(1);
    expect(projectQuantities(r.calculation, plan).materials.find((m) => m.id === "mdf18")!.sheets).toBeNull();
  });

  it("explains when a layout cannot be made", () => {
    const r = calculateProject(doc([cab("base-door")]), settings, catalogue);
    if (!r.ok) throw new Error();
    expect(cuttingPlan(r.calculation, catalogue, settings)[0]!.reason).toMatch(/пропил/);
    const noSheet = { ...catalogue, materials: catalogue.materials.map((m) => ({ ...m, sheetLength: null })) };
    expect(cuttingPlan(r.calculation, noSheet, withCutting)[0]!.reason).toMatch(/размер листа/);
  });
});
