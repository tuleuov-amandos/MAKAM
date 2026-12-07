import { describe, expect, it } from "vitest";
import { migrateProjectDocument, ProjectMigrationError } from "./migrations";
import { newId } from "./ids";
import {
  createEmptyProject,
  PROJECT_SCHEMA_VERSION,
  type PlacedItem,
  type ProjectDocument,
} from "./project";
import { findCollisions, itemsCollide, validateProject } from "./validation";

function box(over: Partial<PlacedItem> = {}): PlacedItem {
  return {
    id: "a",
    catalogId: null,
    name: "Нижний модуль",
    kind: "base",
    x: 300,
    y: 280,
    rotation: 0,
    width: 600,
    depth: 560,
    height: 720,
    elevation: 100,
    config: null,
    ...over,
  };
}

function doc(items: PlacedItem[]): ProjectDocument {
  return { ...createEmptyProject(), items };
}

describe("collisions", () => {
  it("adjacent cabinets do not collide", () => {
    expect(itemsCollide(box(), box({ id: "b", x: 900 }))).toBe(false);
  });
  it("overlapping cabinets collide", () => {
    expect(findCollisions([box(), box({ id: "b", x: 800 })])).toEqual([
      ["a", "b"],
    ]);
  });
  it("a wall cabinet above a base cabinet does not collide", () => {
    const wall = box({
      id: "w",
      kind: "wall",
      y: 150,
      depth: 300,
      elevation: 1400,
    });
    expect(itemsCollide(box(), wall)).toBe(false);
  });
  it("a tall cabinet overlapping a wall cabinet collides", () => {
    const tall = box({ id: "t", kind: "tall", height: 2100 });
    const wall = box({
      id: "w",
      kind: "wall",
      y: 150,
      depth: 300,
      elevation: 1400,
    });
    expect(itemsCollide(tall, wall)).toBe(true);
  });
});

describe("validateProject", () => {
  it("an empty project has no issues", () => {
    expect(validateProject(createEmptyProject())).toEqual([]);
  });
  it("reports collisions and items outside the room", () => {
    const issues = validateProject(
      doc([box(), box({ id: "b", x: 800 }), box({ id: "c", x: -500 })]),
    );
    expect(issues.map((i) => i.code).sort()).toEqual([
      "collision",
      "outside_room",
    ]);
  });
  it("warns when a cabinet blocks a door but not a utility point", () => {
    const d = doc([box()]);
    d.room.openings = [
      {
        id: "d1",
        kind: "door",
        wallIndex: 0,
        offset: 100,
        width: 800,
        elevation: 0,
        height: 2100,
      },
      {
        id: "u1",
        kind: "utility",
        wallIndex: 0,
        offset: 200,
        width: 100,
        elevation: 500,
        height: 100,
      },
    ];
    const issues = validateProject(d);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      code: "blocks_opening",
      severity: "warning",
    });
  });
  it("a base cabinet under a window sill does not block it", () => {
    const d = doc([box()]);
    d.room.openings = [
      {
        id: "w1",
        kind: "window",
        wallIndex: 0,
        offset: 0,
        width: 1200,
        elevation: 900,
        height: 1400,
      },
    ];
    expect(validateProject(d)).toEqual([]);
  });
});

describe("migrateProjectDocument", () => {
  it("accepts a current document (round trip through JSON)", () => {
    const d = doc([box({ x: 300, y: 280 })]);
    expect(migrateProjectDocument(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it("rejects a document from a newer app version", () => {
    expect(() =>
      migrateProjectDocument({
        ...createEmptyProject(),
        schemaVersion: PROJECT_SCHEMA_VERSION + 1,
      }),
    ).toThrow(ProjectMigrationError);
  });
  it("rejects corrupt documents", () => {
    expect(() => migrateProjectDocument(null)).toThrow(ProjectMigrationError);
    expect(() =>
      migrateProjectDocument({ schemaVersion: 1, room: {} }),
    ).toThrow(ProjectMigrationError);
  });
  it("rejects fractional sizes (all sizes are whole millimetres)", () => {
    const d = doc([box({ width: 600.5 })]);
    expect(() => migrateProjectDocument(d)).toThrow(ProjectMigrationError);
  });
});

describe("newId", () => {
  it("generates distinct ids", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
  });
});
