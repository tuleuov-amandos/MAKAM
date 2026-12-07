import { describe, expect, it } from "vitest";
import { migrateProjectDocument, ProjectMigrationError } from "./migrations";
import {
  createEmptyProject,
  DEFAULT_FINISHES,
  DEFAULT_KITCHEN,
  emptyQuote,
  PROJECT_SCHEMA_VERSION,
} from "./project";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A project as stage 1 (format v1) stored it. */
const v1Document = {
  schemaVersion: 1,
  room: {
    vertices: [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 2500 },
      { x: 0, y: 2500 },
    ],
    wallThickness: 100,
    height: 2700,
    openings: [
      {
        id: "op1",
        kind: "window",
        wallIndex: 0,
        offset: 900,
        width: 1200,
        elevation: 850,
        height: 1400,
      },
    ],
  },
  items: [
    {
      id: "it1",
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
    },
  ],
  view: {
    gridSize: 50,
    showGrid: true,
    snapToGrid: true,
    snapToWalls: true,
    snapToObjects: true,
  },
};

describe("migrateProjectDocument", () => {
  it("upgrades a v1 document to the current format", () => {
    const doc = migrateProjectDocument(clone(v1Document));
    expect(doc.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(doc.finishes).toEqual(DEFAULT_FINISHES);
  });
  it("keeps v1 items as plain boxes and keeps all their data", () => {
    const doc = migrateProjectDocument(clone(v1Document));
    expect(doc.items).toEqual([{ ...v1Document.items[0], config: null }]);
    expect(doc.room).toEqual(v1Document.room);
    expect(doc.view).toEqual(v1Document.view);
  });
  it("accepts a current document unchanged", () => {
    const doc = createEmptyProject();
    expect(migrateProjectDocument(clone(doc))).toEqual(doc);
  });
  it("refuses documents from a newer app version", () => {
    expect(() =>
      migrateProjectDocument({
        ...createEmptyProject(),
        schemaVersion: PROJECT_SCHEMA_VERSION + 1,
      }),
    ).toThrow(ProjectMigrationError);
  });
  it("upgrades a v2 document: cabinets become ordinary (not blind), kitchen settings are added", () => {
    const config = {
      front: "double-door",
      drawerCount: 1,
      shelves: 2,
      frontFinish: "oak",
      carcassFinish: null,
    };
    const v2 = {
      ...clone(v1Document),
      schemaVersion: 2,
      items: [
        { ...v1Document.items[0], catalogId: "base-door", config },
        { ...v1Document.items[0], id: "it2", config: null },
      ],
      finishes: { front: "navy", carcass: "white" },
    };
    const doc = migrateProjectDocument(v2);
    expect(doc.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(doc.items[0]!.config).toEqual({ ...config, blind: null });
    expect(doc.items[1]!.config).toBeNull();
    expect(doc.finishes).toEqual({ front: "navy", carcass: "white" });
    expect(doc.kitchen).toEqual(DEFAULT_KITCHEN);
    expect(doc.calculation).toEqual({
      overrides: {},
      extraParts: [],
      extraHardware: [],
    });
    expect(doc.quote).toEqual(emptyQuote());
  });
  it("upgrades a v4 document: the design is kept, no tariff choices yet", () => {
    const v4 = { ...clone(createEmptyProject()), schemaVersion: 4 } as Record<
      string,
      unknown
    >;
    delete v4.quote;
    const doc = migrateProjectDocument(v4);
    expect(doc.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(doc.room).toEqual(createEmptyProject().room);
    expect(doc.quote).toEqual(emptyQuote());
  });
  it("upgrades a v5 document: tariff choices are kept, materials come from the price list", () => {
    const v5 = clone(createEmptyProject()) as unknown as Record<
      string,
      unknown
    > & { quote: Record<string, unknown> };
    v5.schemaVersion = 5;
    v5.quote = {
      materialId: "painted",
      millingId: null,
      visibleSides: 2,
      length: 2400,
      backlight: 0,
      powerBlocks: 0,
      extras: {},
    };
    const doc = migrateProjectDocument(v5);
    expect(doc.schemaVersion).toBe(6);
    expect(doc.quote.materialId).toBe("painted");
    expect(doc.quote.visibleSides).toBe(2);
    expect(doc.quote.estimate).toEqual({
      carcass: null,
      front: null,
      back: null,
      worktop: null,
      plinth: null,
      wastePercent: null,
    });
  });
  it("rejects an invalid cabinet config", () => {
    const doc = createEmptyProject();
    const item = {
      ...v1Document.items[0],
      config: {
        front: "door-left",
        drawerCount: 0,
        shelves: 1,
        frontFinish: null,
        carcassFinish: null,
        blind: null,
      },
    };
    expect(() => migrateProjectDocument({ ...doc, items: [item] })).toThrow(
      ProjectMigrationError,
    );
  });
});
