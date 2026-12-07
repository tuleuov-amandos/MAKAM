import { cabinetConfigSchema, migrateProjectDocument, createEmptyProject, type CabinetConfig } from "@makam/domain";
import { describe, expect, it } from "vitest";
import { allowedFronts, CABINET_TYPES, cabinetFromType, cabinetType, defaultConfig, FRONT_NAMES } from "./catalog";
import { finishById, FINISHES, UNKNOWN_FINISH } from "./finishes";
import { blindPart, frontPanels, itemFinishes, VISUAL_FRONT_GAP } from "./fronts";

const config = (patch: Partial<CabinetConfig>): CabinetConfig => ({
  front: "door-left",
  drawerCount: 1,
  shelves: 0,
  frontFinish: null,
  carcassFinish: null,
  blind: null,
  ...patch,
});
const base = { width: 600, height: 720, kind: "base" as const };

describe("catalogue", () => {
  it("has unique ids and valid default parameters for every type", () => {
    expect(new Set(CABINET_TYPES.map((t) => t.id)).size).toBe(CABINET_TYPES.length);
    for (const t of CABINET_TYPES) {
      const c = defaultConfig(t);
      if (t.category === "appliance") expect(c).toBeNull();
      else expect(cabinetConfigSchema.safeParse(c).success).toBe(true);
    }
  });
  it("creates items that pass the project document schema", () => {
    const doc = createEmptyProject();
    const items = CABINET_TYPES.map((t, i) => cabinetFromType(t, { x: 300 + i * 10, y: 280 }));
    expect(() => migrateProjectDocument({ ...doc, items })).not.toThrow();
    expect(items[0]).toMatchObject({ catalogId: "base-door", width: 600, depth: 560, height: 720, elevation: 100 });
  });
  it("offers the type's fronts, nothing for plain boxes", () => {
    const cab = cabinetFromType(cabinetType("base-drawers")!, { x: 0, y: 0 });
    expect(allowedFronts(cab)).toEqual(["drawers"]);
    expect(allowedFronts({ catalogId: null, config: null })).toEqual([]);
    // An unknown type keeps its current front, so the editor never offers something invalid.
    expect(allowedFronts({ catalogId: "removed-type", config: config({ front: "lift-up" }) })).toEqual(["lift-up"]);
  });
  it("names every front layout", () => {
    for (const t of CABINET_TYPES) for (const f of t.fronts) expect(FRONT_NAMES[f]).toBeTruthy();
  });
});

describe("frontPanels (visual layout, gap = 3 mm)", () => {
  it("uses a 3 mm visual gap", () => expect(VISUAL_FRONT_GAP).toBe(3));

  it("one door covers the face inside the gaps: 600×720 → 594×714 at (3, 3)", () => {
    const [door, ...rest] = frontPanels(base, config({ front: "door-left" }));
    expect(rest).toEqual([]);
    expect(door).toMatchObject({ kind: "door", x: 3, z: 3, width: 594, height: 714, hinge: "left" });
    // Handle on the free (right) edge, 40 mm in, high on a base unit: 3 + 714 × 0.85 = 609.9.
    expect(door!.handle.x).toBeCloseTo(3 + 594 - 40);
    expect(door!.handle.z).toBeCloseTo(609.9);
  });

  it("a right-hinged door has its handle on the left", () => {
    const [door] = frontPanels(base, config({ front: "door-right" }));
    expect(door!.hinge).toBe("right");
    expect(door!.handle.x).toBeCloseTo(43);
  });

  it("two doors split 800 mm into 395.5 + 395.5 with three gaps", () => {
    const [l, r] = frontPanels({ ...base, width: 800 }, config({ front: "double-door" }));
    expect(l).toMatchObject({ x: 3, width: 395.5, hinge: "left" });
    expect(r).toMatchObject({ x: 401.5, width: 395.5, hinge: "right" });
    expect(r!.x + r!.width + 3).toBeCloseTo(800);
  });

  it("three drawers of 720 mm: (720 − 4×3) / 3 = 236 mm each, listed top-down", () => {
    const panels = frontPanels(base, config({ front: "drawers", drawerCount: 3 }));
    expect(panels.map((p) => p.height)).toEqual([236, 236, 236]);
    expect(panels.map((p) => p.z)).toEqual([481, 242, 3]);
    expect(panels.every((p) => p.kind === "drawer" && p.width === 594)).toBe(true);
  });

  it("panels never leave the face of the cabinet", () => {
    for (const front of ["door-left", "door-right", "double-door", "lift-up"] as const) {
      for (const p of frontPanels(base, config({ front }))) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.z).toBeGreaterThanOrEqual(0);
        expect(p.x + p.width).toBeLessThanOrEqual(600);
        expect(p.z + p.height).toBeLessThanOrEqual(720);
      }
    }
  });

  it("a wall unit has its door handle low; an open cabinet has no fronts", () => {
    const [door] = frontPanels({ width: 600, height: 720, kind: "wall" }, config({ front: "door-left" }));
    expect(door!.handle.z).toBeCloseTo(3 + 714 * 0.12);
    expect(frontPanels(base, config({ front: "open" }))).toEqual([]);
    expect(frontPanels(base, config({ front: "lift-up" }))[0]).toMatchObject({ kind: "lift", hinge: "top" });
  });
});

describe("blind corner cabinets", () => {
  it("corner types start blind on the left, with the blind part narrower than the cabinet", () => {
    for (const id of ["base-corner", "wall-corner"]) {
      const t = cabinetType(id)!;
      const c = defaultConfig(t)!;
      expect(c.blind?.side).toBe("left");
      expect(c.blind!.width).toBeLessThan(t.width);
    }
    expect(defaultConfig(cabinetType("base-door")!)!.blind).toBeNull();
  });

  it("1000 mm with a 600 mm blind part on the left: one door 394 wide at x = 603", () => {
    const item = { width: 1000, height: 720, kind: "base" as const };
    const c = config({ front: "door-left", blind: { side: "left", width: 600 } });
    expect(blindPart(item, c)).toEqual({ x: 0, width: 600 });
    const [door, ...rest] = frontPanels(item, c);
    expect(rest).toEqual([]);
    expect(door).toMatchObject({ x: 603, width: 394, height: 714 });
    expect(door!.handle.x).toBeCloseTo(603 + 394 - 39.4);
  });

  it("a blind part on the right leaves the front on the left", () => {
    const item = { width: 1000, height: 720, kind: "base" as const };
    const c = config({ front: "door-right", blind: { side: "right", width: 600 } });
    expect(blindPart(item, c)).toEqual({ x: 400, width: 600 });
    expect(frontPanels(item, c)[0]).toMatchObject({ x: 3, width: 394 });
  });
});

describe("finishes", () => {
  it("has unique ids and #rrggbb colours", () => {
    expect(new Set(FINISHES.map((f) => f.id)).size).toBe(FINISHES.length);
    for (const f of FINISHES) expect(f.color).toMatch(/^#[0-9a-f]{6}$/);
  });
  it("falls back for unknown ids instead of failing", () => {
    expect(finishById("nope")).toBe(UNKNOWN_FINISH);
  });
  it("uses the item's own finish, else the project default", () => {
    const defaults = { front: "white", carcass: "graphite" };
    expect(itemFinishes({ config: config({ frontFinish: "oak" }) }, defaults)).toMatchObject({
      front: { id: "oak" },
      carcass: { id: "graphite" },
    });
    expect(itemFinishes({ config: null }, defaults).front.id).toBe("white");
  });
});
