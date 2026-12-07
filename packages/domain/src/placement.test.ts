import { describe, expect, it } from "vitest";
import { addItems, addOpening } from "./operations";
import { findFreePlacement } from "./placement";
import { createEmptyProject, type PlacedItem } from "./project";

const base = (id: string): PlacedItem => ({
  id,
  catalogId: null,
  name: id,
  kind: "base",
  x: 0,
  y: 0,
  rotation: 0,
  width: 600,
  depth: 560,
  height: 720,
  elevation: 100,
  config: null,
});

describe("findFreePlacement", () => {
  it("puts the first item in the corner of the first wall, back to the wall", () => {
    // Room 3000 × 2500; wall 1 runs along y = 0.
    expect(findFreePlacement(createEmptyProject(), base("a"))).toMatchObject({
      x: 300,
      y: 280,
      rotation: 0,
    });
  });

  it("places the next item beside the previous one", () => {
    const doc = addItems(createEmptyProject(), [
      { ...base("a"), x: 300, y: 280 },
    ]);
    expect(findFreePlacement(doc, base("b"))).toMatchObject({ x: 900, y: 280 });
  });

  it("puts a wall cabinet above a base cabinet (no vertical overlap)", () => {
    const doc = addItems(createEmptyProject(), [
      { ...base("a"), x: 300, y: 280 },
    ]);
    const wallCabinet = {
      ...base("w"),
      kind: "wall" as const,
      depth: 300,
      elevation: 1400,
    };
    expect(findFreePlacement(doc, wallCabinet)).toMatchObject({
      x: 300,
      y: 150,
    });
  });

  it("skips a door and continues on the next wall when the first is full", () => {
    const { doc } = addOpening(createEmptyProject(), {
      kind: "door",
      wallIndex: 0,
      offset: 0,
      width: 3000,
      elevation: 0,
      height: 2100,
    });
    // Wall 2 runs down x = 3000; the item faces left (rotation 90). At y = 300
    // it would reach into the 50 mm zone in front of the door, so the first
    // free 50 mm step is y = 350 (item spans 50..650).
    expect(findFreePlacement(doc, base("a"))).toMatchObject({
      x: 2720,
      y: 350,
      rotation: 90,
    });
  });

  it("returns null when nothing fits", () => {
    const huge = { ...base("a"), width: 5000 };
    expect(findFreePlacement(createEmptyProject(), huge)).toBeNull();
  });
});
