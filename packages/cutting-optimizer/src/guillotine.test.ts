import { describe, expect, it } from "vitest";
import { cutSheets, type CutPart, type Placement, type SheetSpec } from "./guillotine";

// Test input: a 2800 × 2070 sheet, 10 mm trim, 4 mm kerf.
const sheet: SheetSpec = { length: 2800, width: 2070, trim: 10, kerf: 4 };
const part = (key: string, length: number, width: number, quantity = 1, rotatable = true): CutPart => ({
  key,
  label: key,
  length,
  width,
  quantity,
  rotatable,
});

/** Two placements are apart by at least the kerf along x or along y. */
function apart(a: Placement, b: Placement, kerf: number) {
  return a.x + a.length + kerf <= b.x || b.x + b.length + kerf <= a.x || a.y + a.width + kerf <= b.y || b.y + b.width + kerf <= a.y;
}

describe("cutSheets (guillotine heuristic)", () => {
  it("control example: two 1000 × 500 parts", () => {
    // First part at the corner of the usable area (10, 10). Leftover 1780 along the length,
    // 1550 along the width → the cut runs along the length: right strip x = 10 + 1000 + 4 = 1014,
    // full width; below the part y = 10 + 500 + 4 = 514, 1000 long, 1546 wide.
    // The second part fits the strip below exactly in length (short-side leftover 0) → (10, 514).
    const r = cutSheets(sheet, [part("a", 1000, 500, 2, false)]);
    expect(r.sheets).toHaveLength(1);
    expect(r.sheets[0]!.placements.map((p) => [p.x, p.y])).toEqual([
      [10, 10],
      [10, 514],
    ]);
    expect(r.usedArea).toBe(1_000_000);
    expect(r.sheetArea).toBe(2800 * 2070);
    expect(r.wasteArea).toBe(2800 * 2070 - 1_000_000);
    expect(r.utilisation).toBeCloseTo(1_000_000 / 5_796_000);
  });

  it("starts a new sheet when the open ones are full", () => {
    // Usable 2780 × 2050: one 2780 × 2050 part fills a sheet.
    const r = cutSheets(sheet, [part("big", 2780, 2050, 2)]);
    expect(r.sheets).toHaveLength(2);
    expect(r.unplaced).toEqual([]);
  });

  it("rotates a part only when allowed (grain)", () => {
    // 2000 × 2700 fits only turned (2700 along the 2780 length).
    expect(cutSheets(sheet, [part("tall", 2000, 2700, 1, true)]).sheets[0]!.placements[0]).toMatchObject({
      rotated: true,
      length: 2700,
      width: 2000,
    });
    const fixed = cutSheets(sheet, [part("tall", 2000, 2700, 1, false)]);
    expect(fixed.sheets).toEqual([]);
    expect(fixed.unplaced).toEqual([{ key: "tall", label: "tall", length: 2000, width: 2700, count: 1 }]);
  });

  it("keeps every part inside the usable area and the kerf between parts", () => {
    const parts = [
      part("side", 720, 539, 12),
      part("bottom", 568, 539, 6),
      part("shelf", 566, 519, 8),
      part("rail", 568, 100, 12),
      part("tall-side", 2100, 539, 2),
      part("front", 716, 596, 6, false),
    ];
    const r = cutSheets(sheet, parts);
    const placed = r.sheets.reduce((n, s) => n + s.placements.length, 0);
    expect(placed).toBe(46);
    expect(r.unplaced).toEqual([]);
    for (const s of r.sheets) {
      for (const p of s.placements) {
        expect(p.x).toBeGreaterThanOrEqual(10);
        expect(p.y).toBeGreaterThanOrEqual(10);
        expect(p.x + p.length).toBeLessThanOrEqual(2790);
        expect(p.y + p.width).toBeLessThanOrEqual(2060);
      }
      for (let i = 0; i < s.placements.length; i++) {
        for (let j = i + 1; j < s.placements.length; j++) expect(apart(s.placements[i]!, s.placements[j]!, 4)).toBe(true);
      }
    }
    // Fronts are not rotated.
    expect(r.sheets.flatMap((s) => s.placements).filter((p) => p.key === "front" && p.rotated)).toEqual([]);
    expect(r.usedArea).toBe(12 * 720 * 539 + 6 * 568 * 539 + 8 * 566 * 519 + 12 * 568 * 100 + 2 * 2100 * 539 + 6 * 716 * 596);
  });

  it("no parts — no sheets", () => {
    expect(cutSheets(sheet, [])).toMatchObject({ sheets: [], sheetArea: 0, utilisation: 0 });
  });
});
