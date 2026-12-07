import { describe, expect, it } from "vitest";
import { corners } from "./geometry";
import { footprint, type PlacedItem } from "./project";
import { createRoom, lShapedRoom, rectangleRoom, wallsOf } from "./room";
import {
  rotationFacingAwayFrom,
  snapItem,
  snapToObjects,
  snapToWall,
  snapValue,
} from "./snapping";

const room = createRoom(rectangleRoom(3000, 2500));

function box(over: Partial<PlacedItem> = {}): PlacedItem {
  return {
    id: "a",
    catalogId: null,
    name: "Нижний модуль",
    kind: "base",
    x: 0,
    y: 0,
    rotation: 0,
    width: 600,
    depth: 560,
    height: 720,
    elevation: 100,
    config: null,
    ...over,
  };
}

const opts = {
  gridSize: 50,
  snapToGrid: true,
  snapToWalls: true,
  snapToObjects: true,
  threshold: 150,
};

describe("snapValue", () => {
  it("rounds to the grid step", () => {
    expect(snapValue(1234, 50)).toBe(1250);
    expect(snapValue(1224, 50)).toBe(1200);
  });
});

describe("rotationFacingAwayFrom", () => {
  it("gives 0/90/180/270 for the four walls of a rectangle (top, right, bottom, left)", () => {
    expect(wallsOf(room).map(rotationFacingAwayFrom)).toEqual([
      0, 90, 180, 270,
    ]);
  });
});

describe("snapToWall", () => {
  it("puts the back flush against the top wall", () => {
    const r = snapToWall(box({ x: 1000, y: 330 }), room, 150)!;
    expect(r.wall.index).toBe(0);
    expect(r.rotation).toBe(0);
    expect(r.y).toBeCloseTo(280, 6); // depth/2 from the wall at y=0
    expect(r.x).toBeCloseTo(1000, 6);
  });
  it("turns the item to face into the room on the right wall", () => {
    const r = snapToWall(box({ x: 2700, y: 1200 }), room, 150)!;
    expect(r.wall.index).toBe(1);
    expect(r.rotation).toBe(90);
    const back = corners(
      footprint({ ...box(), x: r.x, y: r.y, rotation: r.rotation }),
    );
    // Back corners lie on x = 3000.
    expect(back[0].x).toBeCloseTo(3000, 6);
    expect(back[1].x).toBeCloseTo(3000, 6);
  });
  it("keeps the whole width on the wall near a corner", () => {
    const r = snapToWall(box({ x: 100, y: 290 }), room, 150)!;
    expect(r.x).toBeCloseTo(300, 6);
  });
  it("does not snap when the item is far from every wall", () => {
    expect(snapToWall(box({ x: 1500, y: 1250 }), room, 150)).toBeNull();
  });
  it("snaps to the inner walls of an L-shaped room", () => {
    const l = createRoom(lShapedRoom(4000, 3000, 1500, 1000));
    // Wall 1 runs down the right side (x=4000); wall 2 is the inner step at y=2000, facing up.
    const r = snapToWall(box({ x: 3000, y: 1700 }), l, 150)!;
    expect(r.wall.index).toBe(2);
    expect(r.rotation).toBe(180);
    expect(r.y).toBeCloseTo(2000 - 280, 6);
  });
});

describe("snapToObjects", () => {
  it("abuts the right side of a neighbour when within the threshold", () => {
    const neighbour = box({ id: "n", x: 300, y: 280 });
    const moving = box({ id: "m", x: 940, y: 280 }); // 40 mm gap
    const r = snapToObjects(moving, [neighbour], 150);
    expect(moving.x + r.dx).toBeCloseTo(900, 6);
    expect(r.guides[0]).toMatchObject({
      type: "object",
      itemId: "n",
      edge: "left",
    });
  });
  it("ignores items at a different height (wall cabinet over base)", () => {
    const wallCab = box({
      id: "w",
      kind: "wall",
      x: 300,
      y: 150,
      depth: 300,
      elevation: 1400,
    });
    const r = snapToObjects(box({ x: 940, y: 280 }), [wallCab], 150);
    expect(r.guides).toEqual([]);
  });
  it("ignores items with a different orientation", () => {
    const r = snapToObjects(
      box({ x: 940, y: 280 }),
      [box({ id: "n", x: 300, y: 280, rotation: 90 })],
      150,
    );
    expect(r.guides).toEqual([]);
  });
});

describe("snapItem pipeline", () => {
  it("wall + object snapping lines up a run of cabinets along a wall", () => {
    const first = box({ id: "1", x: 300, y: 280 });
    const r = snapItem(
      box({ id: "2" }),
      { x: 930, y: 320 },
      room,
      [first],
      opts,
    );
    expect(r.rotation).toBe(0);
    expect(r.x).toBeCloseTo(900, 6);
    expect(r.y).toBeCloseTo(280, 6);
    // Side abutment to the neighbour plus back-edge alignment with it.
    expect(r.guides).toEqual([
      { type: "wall", wallIndex: 0 },
      { type: "object", itemId: "1", edge: "left" },
      { type: "object", itemId: "1", edge: "back" },
    ]);
  });
  it("falls back to the grid in open space", () => {
    const r = snapItem(box(), { x: 1512, y: 1238 }, room, [], opts);
    expect([r.x, r.y]).toEqual([1500, 1250]);
  });
  it("leaves the position alone when all snapping is off", () => {
    const r = snapItem(box(), { x: 1512, y: 1238 }, room, [], {
      ...opts,
      snapToGrid: false,
      snapToWalls: false,
      snapToObjects: false,
    });
    expect([r.x, r.y]).toEqual([1512, 1238]);
  });
});
