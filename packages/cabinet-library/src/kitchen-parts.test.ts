import {
  createEmptyProject,
  createRoom,
  DEFAULT_KITCHEN,
  rectsOverlap,
  rectangleRoom,
  type KitchenSettings,
  type PlacedItem,
  type ProjectDocument,
} from "@makam/domain";
import { describe, expect, it } from "vitest";
import { cabinetFromType, cabinetType } from "./catalog";
import { kitchenParts, VISUAL_PLINTH_THICKNESS } from "./kitchen-parts";
import { applyKitchenLayout } from "./layouts";

function room(width: number, depth: number): ProjectDocument {
  return { ...createEmptyProject(), room: createRoom(rectangleRoom(width, depth)) };
}
const settings = (patch: Partial<KitchenSettings> = {}): KitchenSettings => ({ ...DEFAULT_KITCHEN, ...patch });
const cab = (type: string, x: number, y: number, rotation = 0, width?: number): PlacedItem => {
  const item = cabinetFromType(cabinetType(type)!, { x, y }, rotation);
  return width ? { ...item, width } : item;
};
const round = (p: { rect: { center: { x: number; y: number }; width: number; depth: number } }) => ({
  x: Math.round(p.rect.center.x),
  y: Math.round(p.rect.center.y),
  width: Math.round(p.rect.width),
  depth: Math.round(p.rect.depth),
});

describe("kitchenParts", () => {
  it("straight 3000 kitchen: one countertop and one plinth over 2400 mm of base cabinets", () => {
    // Base run 0…2400 along the back wall (y = 0), cabinets 560 deep, top at 100 + 720 = 820.
    const { doc } = applyKitchenLayout(room(3000, 2500), "straight");
    const parts = kitchenParts(doc.items, DEFAULT_KITCHEN);
    const top = parts.filter((p) => p.kind === "countertop");
    expect(top).toHaveLength(1);
    // Depth 560 + overhang 40 = 600, from the wall: centre y = 300.
    expect(round(top[0]!)).toEqual({ x: 1200, y: 300, width: 2400, depth: 600 });
    expect(top[0]).toMatchObject({ bottom: 820, height: 38 });

    const plinth = parts.filter((p) => p.kind === "plinth");
    expect(plinth).toHaveLength(1);
    // Face 50 mm behind the fronts: back of the board at 560 − 50 − 16 = 494, centre 502.
    expect(round(plinth[0]!)).toEqual({ x: 1200, y: 502, width: 2400, depth: VISUAL_PLINTH_THICKNESS });
    expect(plinth[0]).toMatchObject({ bottom: 0, height: 100 });
    // The cornice is off by default; the fridge (appliance) gets nothing.
    expect(parts.some((p) => p.kind === "cornice")).toBe(false);
  });

  it("cornice on wall cabinets: 4 × 600 at the wall, 60 mm on top of 1400 + 720", () => {
    const { doc } = applyKitchenLayout(room(3000, 2500), "straight");
    const cornice = kitchenParts(doc.items, settings({ cornice: { enabled: true, height: 60 } })).filter((p) => p.kind === "cornice");
    expect(cornice.map(round)).toEqual([{ x: 1200, y: 150, width: 2400, depth: 300 }]);
    expect(cornice[0]).toMatchObject({ bottom: 2120, height: 60 });
  });

  it("disabled parts are not drawn", () => {
    const { doc } = applyKitchenLayout(room(3000, 2500), "straight");
    const off = settings({
      countertop: { ...DEFAULT_KITCHEN.countertop, enabled: false },
      plinth: { ...DEFAULT_KITCHEN.plinth, enabled: false },
    });
    expect(kitchenParts(doc.items, off)).toEqual([]);
  });

  it("a gap wider than 2 mm, a different height or rotation starts a new run", () => {
    const items = [
      cab("base-door", 300, 280),
      cab("base-door", 903, 280), // 3 mm gap
      { ...cab("base-door", 1503, 280), height: 700 }, // lower top, touching
      cab("base-door", 2500, 300, 90),
    ];
    const tops = kitchenParts(items, DEFAULT_KITCHEN).filter((p) => p.kind === "countertop");
    expect(tops).toHaveLength(4);
  });

  it("plain boxes and appliances get no parts", () => {
    const box: PlacedItem = { ...cab("base-door", 300, 280), catalogId: null, config: null };
    expect(kitchenParts([box, cab("fridge", 1000, 325)], DEFAULT_KITCHEN)).toEqual([]);
  });

  it("corner kitchen: the shorter countertop is cut where the runs meet, so they do not overlap", () => {
    const { doc } = applyKitchenLayout(room(3600, 3000), "corner");
    const tops = kitchenParts(doc.items, DEFAULT_KITCHEN).filter((p) => p.kind === "countertop");
    expect(tops).toHaveLength(2);
    expect(rectsOverlap(tops[0]!.rect, tops[1]!.rect)).toBe(false);
    // The back countertop is 600 deep, so the side one starts 600 from the back wall.
    const side = tops.find((t) => Math.abs(t.rect.rotation) % 180 !== 0)!;
    const sideStart = side.rect.center.y - side.rect.width / 2;
    expect(Math.round(sideStart)).toBe(600);
  });
});
