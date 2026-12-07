import { addOpening, createEmptyProject, polygonArea, type Opening } from "@makam/domain";
import { describe, expect, it } from "vitest";
import { roomGeometry, utilityMarkers } from "./scene-geometry";

// 3000 × 2500 room, walls 100 mm, ceiling 2700 mm (createEmptyProject).
const withOpening = (o: Omit<Opening, "id">) => addOpening(createEmptyProject(), o).doc;
const window1200 = { kind: "window" as const, wallIndex: 0, offset: 900, width: 1200, elevation: 850, height: 1400 };

describe("roomGeometry", () => {
  it("builds one full-height piece per wall in an empty room", () => {
    const g = roomGeometry(createEmptyProject());
    expect(g.pieces).toHaveLength(4);
    expect(g.pieces.every((p) => p.bottom === 0 && p.top === 2700)).toBe(true);
    // Wall 0 runs along y = 0; its outer face is 100 mm outside, corners mitred to (-100, -100).
    expect(g.pieces[0]!.polygon).toEqual([
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3100, y: -100 },
      { x: -100, y: -100 },
    ]);
    expect(g.walls[0]).toMatchObject({ middle: { x: 1500, y: 0 }, outward: { x: 0, y: -1 } });
  });

  it("cuts a window out of its wall: solid 0–900, below and above the window, solid 2100–3000", () => {
    const g = roomGeometry(withOpening(window1200));
    const wall0 = g.pieces.filter((p) => p.wallIndex === 0);
    expect(wall0.map((p) => [p.polygon[0]!.x, p.polygon[1]!.x, p.bottom, p.top])).toEqual([
      [0, 900, 0, 2700],
      [900, 2100, 0, 850],
      [900, 2100, 2250, 2700],
      [2100, 3000, 0, 2700],
    ]);
    // The cut is square across the wall: 900 mm piece is a 900 × 100 rectangle except at the mitred corner.
    expect(polygonArea(wall0[1]!.polygon)).toBeCloseTo(1200 * 100);
    expect(g.panes).toEqual([
      { wallIndex: 0, center: { x: 1500, y: -50 }, direction: { x: 1, y: 0 }, width: 1200, bottom: 850, top: 2250 },
    ]);
  });

  it("keeps the wall volume: pieces = wall minus the opening", () => {
    const solid = roomGeometry(createEmptyProject()).pieces.filter((p) => p.wallIndex === 0);
    const cut = roomGeometry(withOpening(window1200)).pieces.filter((p) => p.wallIndex === 0);
    const volume = (ps: typeof solid) => ps.reduce((s, p) => s + polygonArea(p.polygon) * (p.top - p.bottom), 0);
    expect(volume(solid) - volume(cut)).toBeCloseTo(1200 * 100 * 1400);
  });

  it("a door to the floor leaves only the lintel above it", () => {
    const g = roomGeometry(withOpening({ kind: "door", wallIndex: 1, offset: 500, width: 800, elevation: 0, height: 2100 }));
    const overDoor = g.pieces.filter((p) => p.wallIndex === 1 && p.bottom > 0);
    expect(overDoor).toHaveLength(1);
    expect(overDoor[0]).toMatchObject({ bottom: 2100, top: 2700 });
    expect(g.pieces.filter((p) => p.wallIndex === 1 && p.bottom === 0 && p.top < 2700)).toHaveLength(0);
    expect(g.panes).toEqual([]);
  });

  it("does not cut walls for utility points; shows them as markers", () => {
    const doc = withOpening({ kind: "utility", wallIndex: 2, offset: 1000, width: 100, elevation: 500, height: 100, label: "Вода" });
    expect(roomGeometry(doc).pieces).toHaveLength(4);
    // Wall 2 runs from (3000, 2500) to (0, 2500): 1050 mm along it is x = 1950.
    expect(utilityMarkers(doc)).toEqual([{ id: expect.any(String), label: "Вода", position: { x: 1950, y: 2500 }, height: 550 }]);
  });
});
