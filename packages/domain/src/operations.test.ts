import { describe, expect, it } from "vitest";
import {
  addItems,
  addOpening,
  duplicateItems,
  moveItems,
  removeItems,
  reorderItems,
  rotateItems,
  setKitchenSettings,
  setProjectFinishes,
  updateItem,
  updateItemConfig,
  updateOpening,
} from "./operations";
import {
  createEmptyProject,
  type PlacedItem,
  type ProjectDocument,
} from "./project";

function box(id: string, x: number, y = 280): PlacedItem {
  return {
    id,
    catalogId: null,
    name: id,
    kind: "base",
    x,
    y,
    rotation: 0,
    width: 600,
    depth: 560,
    height: 720,
    elevation: 100,
    config: null,
  };
}

const base = (): ProjectDocument =>
  addItems(createEmptyProject(), [
    box("a", 300),
    box("b", 900),
    box("c", 1500),
  ]);
const ids = (d: ProjectDocument) => d.items.map((i) => i.id);

describe("item operations", () => {
  it("never mutate the input document", () => {
    const d = base();
    const snapshot = JSON.stringify(d);
    moveItems(d, ["a"], 10, 10);
    rotateItems(d, ["a", "b"], 90);
    removeItems(d, ["a"]);
    updateItem(d, "a", { width: 450 });
    expect(JSON.stringify(d)).toBe(snapshot);
  });

  it("moves only the selected items", () => {
    const d = moveItems(base(), ["a", "c"], 100, -20);
    expect(d.items.map((i) => [i.x, i.y])).toEqual([
      [400, 260],
      [900, 280],
      [1600, 260],
    ]);
  });

  it("rotates a single item in place", () => {
    const d = rotateItems(base(), ["b"], 90);
    expect(d.items[1]).toMatchObject({ x: 900, y: 280, rotation: 90 });
  });

  it("rotates a group around its common centre", () => {
    // a: x 0..600, b: x 600..1200 → centre (600, 280)
    const d = rotateItems(base(), ["a", "b"], 90);
    const [a, b] = d.items;
    expect(a!.x).toBeCloseTo(600, 6);
    expect(a!.y).toBeCloseTo(-20, 6);
    expect(b!.x).toBeCloseTo(600, 6);
    expect(b!.y).toBeCloseTo(580, 6);
    expect(a!.rotation).toBe(90);
  });

  it("normalizes rotation", () => {
    expect(rotateItems(base(), ["a"], -90).items[0]!.rotation).toBe(270);
  });

  it("validates sizes as whole millimetres", () => {
    expect(updateItem(base(), "a", { width: 450 }).items[0]!.width).toBe(450);
    expect(() => updateItem(base(), "a", { width: 450.5 })).toThrow(/целым/);
    expect(() => updateItem(base(), "a", { depth: 0 })).toThrow();
    expect(() => updateItem(base(), "a", { elevation: -1 })).toThrow();
  });

  it("duplicates with new ids and an offset", () => {
    const { doc, newIds } = duplicateItems(base(), ["a"], { x: 0, y: 700 });
    expect(doc.items).toHaveLength(4);
    expect(newIds).toHaveLength(1);
    expect(newIds[0]).not.toBe("a");
    expect(doc.items[3]).toMatchObject({ x: 300, y: 980, width: 600 });
  });

  it("removes items", () => {
    expect(ids(removeItems(base(), ["b"]))).toEqual(["a", "c"]);
  });
});

describe("reorderItems", () => {
  it("brings to front and sends to back", () => {
    expect(ids(reorderItems(base(), ["a"], "front"))).toEqual(["b", "c", "a"]);
    expect(ids(reorderItems(base(), ["c"], "back"))).toEqual(["c", "a", "b"]);
  });
  it("moves one step forward and backward", () => {
    expect(ids(reorderItems(base(), ["a"], "forward"))).toEqual([
      "b",
      "a",
      "c",
    ]);
    expect(ids(reorderItems(base(), ["c"], "backward"))).toEqual([
      "a",
      "c",
      "b",
    ]);
  });
  it("keeps the relative order of a moved group", () => {
    expect(ids(reorderItems(base(), ["a", "b"], "front"))).toEqual([
      "c",
      "a",
      "b",
    ]);
  });
});

describe("openings", () => {
  it("adds and updates an opening with validation", () => {
    const { doc, id } = addOpening(createEmptyProject(), {
      kind: "window",
      wallIndex: 0,
      offset: 900,
      width: 1200,
      elevation: 850,
      height: 1400,
    });
    expect(doc.room.openings).toHaveLength(1);
    expect(
      updateOpening(doc, id, { width: 1000 }).room.openings[0]!.width,
    ).toBe(1000);
    // 3000 mm wall: offset 900 + width 2500 does not fit.
    expect(() => updateOpening(doc, id, { width: 2500 })).toThrow(
      /выходит за пределы стены/,
    );
  });
});

describe("updateItemConfig", () => {
  const cabinet = (): PlacedItem => ({
    ...box("a", 300),
    catalogId: "base-door",
    config: {
      front: "door-left",
      drawerCount: 1,
      shelves: 1,
      frontFinish: null,
      carcassFinish: null,
      blind: null,
    },
  });
  const docWith = (item: PlacedItem) => addItems(createEmptyProject(), [item]);

  it("changes cabinet parameters without touching other fields", () => {
    const doc = updateItemConfig(docWith(cabinet()), "a", {
      front: "drawers",
      drawerCount: 3,
    });
    expect(doc.items[0]!.config).toEqual({
      front: "drawers",
      drawerCount: 3,
      shelves: 1,
      frontFinish: null,
      carcassFinish: null,
      blind: null,
    });
    expect(doc.items[0]!.width).toBe(600);
  });
  it("rejects values outside the allowed range", () => {
    expect(() =>
      updateItemConfig(docWith(cabinet()), "a", { drawerCount: 0 }),
    ).toThrow(RangeError);
    expect(() =>
      updateItemConfig(docWith(cabinet()), "a", { shelves: 11 }),
    ).toThrow(RangeError);
  });
  it("makes a cabinet blind-corner, but the blind part must be narrower than the cabinet", () => {
    const doc = updateItemConfig(docWith(cabinet()), "a", {
      blind: { side: "left", width: 400 },
    });
    expect(doc.items[0]!.config!.blind).toEqual({ side: "left", width: 400 });
    expect(() =>
      updateItemConfig(docWith(cabinet()), "a", {
        blind: { side: "left", width: 600 },
      }),
    ).toThrow(/уже шкафа/);
  });
  it("refuses plain boxes, which have no cabinet parameters", () => {
    expect(() =>
      updateItemConfig(docWith(box("a", 300)), "a", { shelves: 2 }),
    ).toThrow(RangeError);
  });
});

describe("setProjectFinishes", () => {
  it("changes one default finish", () => {
    expect(
      setProjectFinishes(createEmptyProject(), { front: "oak" }).finishes,
    ).toEqual({ front: "oak", carcass: "white" });
  });
  it("rejects an empty id", () => {
    expect(() =>
      setProjectFinishes(createEmptyProject(), { front: "" }),
    ).toThrow(RangeError);
  });
});

describe("setKitchenSettings", () => {
  it("patches one part and keeps the others", () => {
    const doc = setKitchenSettings(createEmptyProject(), {
      countertop: { thickness: 26 },
    });
    expect(doc.kitchen.countertop).toMatchObject({
      thickness: 26,
      overhang: 40,
      enabled: true,
    });
    expect(doc.kitchen.plinth).toEqual(createEmptyProject().kitchen.plinth);
  });
  it("rejects values out of range", () => {
    expect(() =>
      setKitchenSettings(createEmptyProject(), {
        countertop: { thickness: 5 },
      }),
    ).toThrow(RangeError);
    expect(() =>
      setKitchenSettings(createEmptyProject(), { plinth: { setback: -1 } }),
    ).toThrow(RangeError);
    expect(() =>
      setKitchenSettings(createEmptyProject(), { cornice: { height: 10.5 } }),
    ).toThrow(RangeError);
  });
});

describe("quote choices", () => {
  it("setQuote validates and drops zero extras; lowerRunLength sums lower cabinets", async () => {
    const { setQuote, lowerRunLength, createEmptyProject } =
      await import("./index");
    let doc = createEmptyProject();
    doc = setQuote(doc, {
      materialId: "painted",
      extras: { stone1: 3.5, aventos: 0 },
    });
    expect(doc.quote.extras).toEqual({ stone1: 3.5 });
    expect(() => setQuote(doc, { visibleSides: 9 })).toThrow(RangeError);
    expect(() => setQuote(doc, { extras: { x: 1.234 } })).toThrow(
      "Не больше двух знаков после запятой",
    );
    expect(lowerRunLength(doc)).toBe(0);
    const d = base();
    d.items[1] = { ...d.items[1]!, kind: "wall" };
    d.items[2] = { ...d.items[2]!, kind: "base", width: 800 };
    expect(lowerRunLength(d)).toBe(600 + 800);
  });
});
