import { describe, expect, it } from "vitest";
import {
  angleDifference,
  corners,
  isSimplePolygon,
  normalizeAngle,
  overlapDepth,
  pointInPolygon,
  polygonArea,
  rectsOverlap,
  rotate,
  worldToLocal,
} from "./geometry";

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe("rotate (clockwise on screen, y down)", () => {
  it("turns +x into +y at 90°", () =>
    close(rotate({ x: 1, y: 0 }, 90), { x: 0, y: 1 }));
  it("turns +y into -x at 90°", () =>
    close(rotate({ x: 0, y: 1 }, 90), { x: -1, y: 0 }));
});

describe("angles", () => {
  it("normalizes into [0, 360)", () => {
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(720)).toBe(0);
  });
  it("measures the short way round", () => {
    expect(angleDifference(350, 10)).toBe(20);
    expect(angleDifference(0, 180)).toBe(180);
  });
});

describe("corners", () => {
  it("returns back-left, back-right, front-right, front-left for an unrotated 600×560 box", () => {
    const c = corners({
      center: { x: 300, y: 280 },
      width: 600,
      depth: 560,
      rotation: 0,
    });
    close(c[0], { x: 0, y: 0 });
    close(c[1], { x: 600, y: 0 });
    close(c[2], { x: 600, y: 560 });
    close(c[3], { x: 0, y: 560 });
  });
  it("puts the back on the right when rotated 90°", () => {
    const c = corners({
      center: { x: 0, y: 0 },
      width: 600,
      depth: 560,
      rotation: 90,
    });
    // back-left (-300,-280) rotated 90° → (280,-300)
    close(c[0], { x: 280, y: -300 });
  });
  it("round-trips through the local frame", () => {
    const r = {
      center: { x: 100, y: 50 },
      width: 600,
      depth: 560,
      rotation: 37,
    };
    close(worldToLocal(r, corners(r)[2]), { x: 300, y: 280 });
  });
});

describe("overlap (SAT)", () => {
  const a = { center: { x: 300, y: 280 }, width: 600, depth: 560, rotation: 0 };
  it("touching boxes do not overlap", () => {
    const b = { ...a, center: { x: 900, y: 280 } };
    expect(overlapDepth(a, b)).toBe(0);
    expect(rectsOverlap(a, b)).toBe(false);
  });
  it("detects a 10 mm overlap", () => {
    const b = { ...a, center: { x: 890, y: 280 } };
    expect(overlapDepth(a, b)).toBeCloseTo(10, 6);
    expect(rectsOverlap(a, b)).toBe(true);
  });
  it("detects overlap with a rotated box", () => {
    const b = {
      center: { x: 650, y: 280 },
      width: 200,
      depth: 200,
      rotation: 45,
    };
    expect(rectsOverlap(a, b)).toBe(true);
  });
  it("rotated box clear of the corner does not overlap", () => {
    const b = {
      center: { x: 760, y: -160 },
      width: 200,
      depth: 200,
      rotation: 45,
    };
    expect(rectsOverlap(a, b)).toBe(false);
  });
});

describe("polygons", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 1000 },
    { x: 0, y: 1000 },
  ];
  it("computes area", () => expect(polygonArea(square)).toBe(1_000_000));
  it("point in polygon, including edges", () => {
    expect(pointInPolygon({ x: 500, y: 500 }, square)).toBe(true);
    expect(pointInPolygon({ x: 1000, y: 500 }, square)).toBe(true);
    expect(pointInPolygon({ x: 1001, y: 500 }, square)).toBe(false);
  });
  it("accepts a simple polygon and rejects a bow-tie", () => {
    expect(isSimplePolygon(square)).toBe(true);
    expect(
      isSimplePolygon([
        { x: 0, y: 0 },
        { x: 1000, y: 1000 },
        { x: 1000, y: 0 },
        { x: 0, y: 1000 },
      ]),
    ).toBe(false);
  });
  it("rejects duplicate vertices and degenerate outlines", () => {
    expect(isSimplePolygon([square[0]!, square[0]!, square[2]!])).toBe(false);
    expect(isSimplePolygon(square.slice(0, 2))).toBe(false);
  });
});
