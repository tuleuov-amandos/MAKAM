import { describe, expect, it } from "vitest";
import {
  add,
  pointInPolygon,
  polygonArea,
  scale,
  type Point,
} from "./geometry";
import {
  createRoom,
  lShapedRoom,
  moveRoomVertex,
  rectangleRoom,
  setWallLength,
  uShapedRoom,
  validateRoom,
  wallsOf,
} from "./room";

function expectNormalsPointInside(vertices: Point[]) {
  for (const wall of wallsOf({ vertices })) {
    const mid = add(wall.start, scale(wall.direction, wall.length / 2));
    expect(
      pointInPolygon(add(mid, scale(wall.inwardNormal, 10)), vertices, 0),
    ).toBe(true);
    expect(
      pointInPolygon(add(mid, scale(wall.inwardNormal, -10)), vertices, 0),
    ).toBe(false);
  }
}

describe("room shapes", () => {
  it("rectangle 3000×2500 has 4 walls and the right area", () => {
    const v = rectangleRoom(3000, 2500);
    expect(wallsOf({ vertices: v }).map((w) => w.length)).toEqual([
      3000, 2500, 3000, 2500,
    ]);
    expect(polygonArea(v)).toBe(7_500_000);
  });
  it("L-shape removes the corner rectangle", () => {
    const v = lShapedRoom(4000, 3000, 1500, 1000);
    expect(v).toHaveLength(6);
    expect(polygonArea(v)).toBe(4000 * 3000 - 1500 * 1000);
  });
  it("U-shape removes the notch", () => {
    const v = uShapedRoom(4000, 3000, 1000, 2000, 1200);
    expect(v).toHaveLength(8);
    expect(polygonArea(v)).toBe(4000 * 3000 - 2000 * 1200);
  });
  it("rejects impossible cut-outs and non-integer sizes", () => {
    expect(() => lShapedRoom(3000, 3000, 3000, 100)).toThrow();
    expect(() => uShapedRoom(3000, 3000, 1000, 2000, 100)).toThrow();
    expect(() => rectangleRoom(3000.5, 2000)).toThrow();
  });
});

describe("wall normals point into the room", () => {
  it("rectangle", () => expectNormalsPointInside(rectangleRoom(3000, 2500)));
  it("rectangle drawn in the opposite direction", () =>
    expectNormalsPointInside(rectangleRoom(3000, 2500).reverse()));
  it("L-shape (concave corner)", () =>
    expectNormalsPointInside(lShapedRoom(4000, 3000, 1500, 1000)));
  it("U-shape", () =>
    expectNormalsPointInside(uShapedRoom(4000, 3000, 1000, 2000, 1200)));
});

describe("validation", () => {
  it("accepts a valid room with a window", () => {
    const room = createRoom(rectangleRoom(3000, 2500), {
      openings: [
        {
          id: "w1",
          kind: "window",
          wallIndex: 0,
          offset: 1000,
          width: 1200,
          elevation: 900,
          height: 1400,
        },
      ],
    });
    expect(validateRoom(room)).toEqual([]);
  });
  it("reports an opening that runs past the wall end", () => {
    const room = { ...createRoom(rectangleRoom(3000, 2500)) };
    room.openings = [
      {
        id: "d1",
        kind: "door",
        wallIndex: 1,
        offset: 2000,
        width: 900,
        elevation: 0,
        height: 2100,
      },
    ];
    expect(validateRoom(room).join()).toMatch(/d1/);
  });
});

describe("moveRoomVertex", () => {
  const room = createRoom(rectangleRoom(3000, 2500));
  it("moves a corner and rounds to whole mm", () => {
    const moved = moveRoomVertex(room, 2, { x: 3200.4, y: 2600.6 })!;
    expect(moved.vertices[2]).toEqual({ x: 3200, y: 2601 });
  });
  it("allows a concave outline", () => {
    expect(moveRoomVertex(room, 2, { x: -500, y: -500 })).not.toBeNull();
  });
  it("refuses a move that makes the outline self-intersect", () => {
    // (1500,-500) makes the edge to (0,2500) cross the top wall.
    expect(moveRoomVertex(room, 2, { x: 1500, y: -500 })).toBeNull();
  });
  it("clamps an opening on a wall that got shorter", () => {
    const withDoor = {
      ...room,
      openings: [
        {
          id: "d",
          kind: "door" as const,
          wallIndex: 0,
          offset: 2000,
          width: 900,
          elevation: 0,
          height: 2100,
        },
      ],
    };
    const moved = moveRoomVertex(withDoor, 1, { x: 2500, y: 0 })!;
    expect(
      moved.openings[0]!.offset + moved.openings[0]!.width,
    ).toBeLessThanOrEqual(2500);
  });
});

describe("setWallLength", () => {
  it("stretches a rectangle: the opposite wall follows", () => {
    const room = createRoom(rectangleRoom(3000, 2500));
    const r = setWallLength(room, 0, 3600)!;
    expect(wallsOf(r).map((w) => Math.round(w.length))).toEqual([
      3600, 2500, 3600, 2500,
    ]);
  });
  it("changes one leg of an L-shaped room", () => {
    const room = createRoom(lShapedRoom(4000, 3000, 1500, 1000));
    const r = setWallLength(room, 1, 2400)!; // right side, was 2000
    expect(Math.round(wallsOf(r)[1]!.length)).toBe(2400);
    expect(validateRoom(r)).toEqual([]);
  });
  it("refuses a length that breaks the outline or is not whole mm", () => {
    const room = createRoom(lShapedRoom(4000, 3000, 1500, 1000));
    expect(setWallLength(room, 1, 3000)).toBeNull(); // the step wall would get zero length
    expect(setWallLength(room, 1, 3500)).not.toBeNull(); // a valid stepped outline
    expect(setWallLength(room, 0, 1000.5)).toBeNull();
  });
});
