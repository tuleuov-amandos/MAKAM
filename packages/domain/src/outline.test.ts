import { describe, expect, it } from "vitest";
import { rayToPolygon } from "./geometry";
import { lShapedRoom, outerOutline, rectangleRoom } from "./room";

describe("outerOutline", () => {
  it("offsets a rectangle by the wall thickness", () => {
    expect(
      outerOutline({ vertices: rectangleRoom(3000, 2500), wallThickness: 100 }),
    ).toEqual([
      { x: -100, y: -100 },
      { x: 3100, y: -100 },
      { x: 3100, y: 2600 },
      { x: -100, y: 2600 },
    ]);
  });
  it("mitres the inner (reflex) corner of an L-shaped room", () => {
    // Inner corner at (2500, 2000) of a 4000×3000 room with a 1500×1000 cut.
    const outer = outerOutline({
      vertices: lShapedRoom(4000, 3000, 1500, 1000),
      wallThickness: 100,
    });
    expect(outer[3]!.x).toBeCloseTo(2600, 9);
    expect(outer[3]!.y).toBeCloseTo(2100, 9);
  });
  it("does not depend on the vertex order", () => {
    const outer = outerOutline({
      vertices: [...rectangleRoom(1000, 1000)].reverse(),
      wallThickness: 50,
    });
    expect(outer[0]).toEqual({ x: -50, y: 1050 });
  });
});

describe("rayToPolygon", () => {
  const room = rectangleRoom(3000, 2500);
  it("measures the distance to the first wall hit", () => {
    expect(rayToPolygon({ x: 600, y: 280 }, { x: 1, y: 0 }, room)).toBeCloseTo(
      2400,
      9,
    );
    expect(rayToPolygon({ x: 600, y: 280 }, { x: 0, y: 1 }, room)).toBeCloseTo(
      2220,
      9,
    );
  });
  it("ignores the wall the origin is on", () => {
    expect(rayToPolygon({ x: 600, y: 0 }, { x: 0, y: 1 }, room)).toBeCloseTo(
      2500,
      9,
    );
  });
  it("returns null when the ray leaves without hitting", () => {
    expect(rayToPolygon({ x: 5000, y: 5000 }, { x: 1, y: 0 }, room)).toBeNull();
  });
});
