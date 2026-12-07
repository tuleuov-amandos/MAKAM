import {
  addOpening,
  createEmptyProject,
  createRoom,
  lShapedRoom,
  migrateProjectDocument,
  rectangleRoom,
  validateProject,
  type PlacedItem,
  type ProjectDocument,
} from "@makam/domain";
import { describe, expect, it } from "vitest";
import { applyKitchenLayout, KITCHEN_LAYOUTS } from "./layouts";

function room(width: number, depth: number): ProjectDocument {
  return { ...createEmptyProject(), room: createRoom(rectangleRoom(width, depth)) };
}

const byKind = (items: PlacedItem[], kind: PlacedItem["kind"]) => items.filter((i) => i.kind === kind);
const summary = (items: PlacedItem[]) => items.map((i) => `${i.catalogId}:${i.width}@${Math.round(i.x)},${Math.round(i.y)},${i.rotation}`);

describe("applyKitchenLayout", () => {
  it("adds nothing for 'none'", () => {
    const doc = room(3000, 2500);
    expect(applyKitchenLayout(doc, "none")).toEqual({ doc, gaps: [] });
  });

  it("straight: sink, drawers, door cabinets and a fridge along the back wall", () => {
    // Back wall 3000: sink 800 + drawers 600 + door 600 = 2000, then 400 is
    // left before the fridge block (600): one 400 door cabinet fills it.
    const { doc, gaps } = applyKitchenLayout(room(3000, 2500), "straight");
    expect(summary(byKind(doc.items, "base"))).toEqual([
      "base-sink:800@400,280,0",
      "base-drawers:600@1100,280,0",
      "base-door:600@1700,280,0",
      "base-door:400@2200,280,0",
    ]);
    expect(summary(byKind(doc.items, "appliance"))).toEqual(["fridge:600@2700,325,0"]);
    // Wall cabinets over the base run (not over the fridge): 4 × 600 = 2400.
    expect(byKind(doc.items, "wall").map((i) => i.width)).toEqual([600, 600, 600, 600]);
    expect(byKind(doc.items, "wall").every((i) => i.y === 150 && i.elevation === 1400)).toBe(true);
    expect(gaps).toEqual([]);
  });

  it("reports what is left when a narrow cabinet would be below the minimum", () => {
    // 3120 wall: 2520 before the fridge → 800 + 600 + 600 = 2000; the rest, 520,
    // rounded down to 50 gives a 500 cabinet and leaves a 20 mm gap.
    const { gaps, doc } = applyKitchenLayout(room(3120, 2500), "straight");
    expect(byKind(doc.items, "base").map((i) => i.width)).toEqual([800, 600, 600, 500]);
    expect(gaps).toEqual([{ wallIndex: 0, length: 20 }]);
  });

  it("corner: the left run stops at the back run's depth, wall cabinets at theirs", () => {
    const { doc } = applyKitchenLayout(room(3000, 2500), "corner");
    const left = doc.items.filter((i) => i.rotation === 90 || i.rotation === 270);
    // Left wall (x = 0) faces right: rotation 270. Base run covers y 560..2500 = 1940:
    // 3 × 600 + nothing (140 < 300) → gap 140.
    const leftBase = byKind(left, "base");
    expect(leftBase.map((i) => i.width)).toEqual([600, 600, 600]);
    expect(Math.min(...leftBase.map((i) => i.y - i.width / 2))).toBeGreaterThanOrEqual(560);
    const leftWall = byKind(left, "wall");
    expect(Math.min(...leftWall.map((i) => i.y - i.width / 2))).toBeGreaterThanOrEqual(300);
  });

  it("corner 3600 × 3000: blind corner cabinets in the corner, their blind part behind the left run", () => {
    const { doc } = applyKitchenLayout(room(3600, 3000), "corner");
    const corners = doc.items.filter((i) => i.config?.blind);
    expect(summary(corners)).toEqual(["base-corner:1000@500,280,0", "wall-corner:900@450,150,0"]);
    expect(corners.map((i) => i.config!.blind)).toEqual([
      { side: "left", width: 600 },
      { side: "left", width: 350 },
    ]);
    // The back run continues after the corner cabinet: sink at 1000…1800.
    expect(summary(byKind(doc.items, "base")).slice(1, 3)).toEqual(["base-sink:800@1400,280,0", "base-drawers:600@2100,280,0"]);
  });

  it("u: corner cabinets at both ends of the back run, blind towards each side run", () => {
    const { doc } = applyKitchenLayout(room(3600, 3000), "u");
    const corners = doc.items.filter((i) => i.config?.blind && i.kind === "base");
    expect(corners.map((i) => [Math.round(i.x), i.config!.blind!.side])).toEqual([
      [500, "left"],
      [3100, "right"],
    ]);
  });

  it("no corner cabinet where a door takes the corner", () => {
    const base = room(3600, 3000);
    const withDoor = addOpening(base, { kind: "door", wallIndex: 0, offset: 100, width: 800, elevation: 0, height: 2000 }).doc;
    const { doc } = applyKitchenLayout(withDoor, "corner");
    expect(doc.items.some((i) => i.catalogId === "base-corner")).toBe(false);
  });

  it.each(KITCHEN_LAYOUTS)("%s: no collisions, everything inside a 3600 × 3000 room, valid document", (layout) => {
    const { doc } = applyKitchenLayout(room(3600, 3000), layout);
    expect(validateProject(doc)).toEqual([]);
    expect(() => migrateProjectDocument(doc)).not.toThrow();
  });

  it("works in an L-shaped room without collisions", () => {
    const doc = { ...createEmptyProject(), room: createRoom(lShapedRoom(4000, 3000, 1500, 1000)) };
    for (const layout of KITCHEN_LAYOUTS) expect(validateProject(applyKitchenLayout(doc, layout).doc)).toEqual([]);
  });

  it("keeps clear of a door and leaves base cabinets under a window", () => {
    let doc = room(3600, 3000);
    doc = addOpening(doc, { kind: "door", wallIndex: 0, offset: 0, width: 800, elevation: 0, height: 2100 }).doc;
    doc = addOpening(doc, { kind: "window", wallIndex: 0, offset: 1600, width: 1200, elevation: 900, height: 1400 }).doc;
    const result = applyKitchenLayout(doc, "straight");
    expect(validateProject(result.doc)).toEqual([]);
    const back = result.doc.items.filter((i) => i.rotation === 0);
    // Nothing in the door span (x 0..800).
    expect(back.every((i) => i.x - i.width / 2 >= 800)).toBe(true);
    // Base cabinets continue under the window; wall cabinets skip it (x 1600..2800).
    expect(byKind(back, "base").some((i) => i.x > 1600 && i.x < 2800)).toBe(true);
    expect(byKind(back, "wall").every((i) => i.x + i.width / 2 <= 1600 || i.x - i.width / 2 >= 2800)).toBe(true);
  });

  it("does not change existing items", () => {
    const start = applyKitchenLayout(room(3600, 3000), "straight").doc;
    const again = applyKitchenLayout({ ...start, items: [] }, "none").doc;
    expect(again.items).toEqual([]);
    expect(applyKitchenLayout(start, "none").doc.items).toBe(start.items);
  });
});
