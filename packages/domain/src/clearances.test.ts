import { describe, expect, it } from "vitest";
import { itemClearances } from "./clearances";
import type { PlacedItem } from "./project";
import { rectangleRoom } from "./room";

const room = { vertices: rectangleRoom(3000, 2500) };
const cab = (
  id: string,
  x: number,
  patch: Partial<PlacedItem> = {},
): PlacedItem => ({
  id,
  catalogId: null,
  name: id,
  kind: "base",
  x,
  y: 280,
  rotation: 0,
  width: 600,
  depth: 560,
  height: 720,
  elevation: 100,
  config: null,
  ...patch,
});
const bySide = (c: ReturnType<typeof itemClearances>) =>
  Object.fromEntries(
    c.map((x) => [x.side, [Math.round(x.distance), x.target]]),
  );

describe("itemClearances", () => {
  it("measures to the walls; the back against the wall is left out", () => {
    // Item x 700..1300, y 0..560.
    expect(bySide(itemClearances(cab("a", 1000), room, []))).toEqual({
      left: [700, "wall"],
      right: [1700, "wall"],
      front: [1940, "wall"],
    });
  });

  it("stops at a neighbouring cabinet at the same height", () => {
    const c = bySide(itemClearances(cab("a", 1000), room, [cab("b", 1750)]));
    // b spans x 1450..2050: gap from 1300 is 150.
    expect(c.right).toEqual([150, "item"]);
    expect(c.left).toEqual([700, "wall"]);
  });

  it("ignores cabinets at another height (a wall cabinet above)", () => {
    const wallCab = cab("w", 1750, {
      kind: "wall",
      elevation: 1400,
      depth: 300,
      y: 150,
    });
    expect(
      bySide(itemClearances(cab("a", 1000), room, [wallCab])).right,
    ).toEqual([1700, "wall"]);
  });

  it("leaves out sides that touch a neighbour", () => {
    expect(
      bySide(itemClearances(cab("a", 1000), room, [cab("b", 1600)])).right,
    ).toBeUndefined();
  });
});
