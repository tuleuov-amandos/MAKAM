import { z } from "zod";
import { corners, type OrientedRect } from "./geometry";
import { createRoom, rectangleRoom, type Room } from "./room";

/**
 * The project document: everything about one kitchen design, stored as
 * versioned JSON (Project.document in the database). All lengths are integer
 * millimetres. Bump PROJECT_SCHEMA_VERSION and add a migration in
 * migrations.ts whenever this format changes.
 */
export const PROJECT_SCHEMA_VERSION = 1;

/** Placement layer of an item: decides height defaults and which items can collide. */
export const ITEM_KINDS = ["base", "wall", "tall", "appliance", "panel"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/**
 * An item placed on the plan. In stage 1 this is a dimensioned box
 * (габаритный модуль); construction details and production rules arrive with
 * the cabinet library (stage 2) and calculation engine (stage 3).
 */
export interface PlacedItem {
  id: string;
  /** Catalogue entry the item was created from (stage 2+); null for a plain box. */
  catalogId: string | null;
  name: string;
  kind: ItemKind;
  /** Centre of the footprint on the plan. */
  x: number;
  y: number;
  /** Degrees clockwise. The back of the item is its local -y side. */
  rotation: number;
  width: number;
  depth: number;
  height: number;
  /** Height of the item's bottom above the floor (e.g. wall cabinets). */
  elevation: number;
}

export interface ViewSettings {
  gridSize: number;
  showGrid: boolean;
  snapToGrid: boolean;
  snapToWalls: boolean;
  snapToObjects: boolean;
}

export interface ProjectDocument {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  room: Room;
  items: PlacedItem[];
  view: ViewSettings;
}

const mm = z.number().int();
const positiveMm = mm.positive();
const point = z.object({ x: mm, y: mm });

export const openingSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["window", "door", "utility"]),
  wallIndex: z.number().int().nonnegative(),
  offset: mm.nonnegative(),
  width: positiveMm,
  elevation: mm.nonnegative(),
  height: positiveMm,
  label: z.string().max(100).optional(),
});

export const roomSchema = z.object({
  vertices: z.array(point).min(3).max(64),
  wallThickness: positiveMm,
  height: positiveMm,
  openings: z.array(openingSchema).max(100),
});

export const placedItemSchema = z.object({
  id: z.string().min(1),
  catalogId: z.string().min(1).nullable(),
  name: z.string().min(1).max(100),
  kind: z.enum(ITEM_KINDS),
  // Positions may be fractional after rotation snapping; sizes are whole mm.
  x: z.number().finite(),
  y: z.number().finite(),
  rotation: z.number().finite(),
  width: positiveMm,
  depth: positiveMm,
  height: positiveMm,
  elevation: mm.nonnegative(),
});

export const viewSettingsSchema = z.object({
  gridSize: z.number().int().min(1).max(1000),
  showGrid: z.boolean(),
  snapToGrid: z.boolean(),
  snapToWalls: z.boolean(),
  snapToObjects: z.boolean(),
});

export const projectDocumentSchema = z.object({
  schemaVersion: z.literal(PROJECT_SCHEMA_VERSION),
  room: roomSchema,
  items: z.array(placedItemSchema).max(500),
  view: viewSettingsSchema,
});

export const DEFAULT_VIEW: ViewSettings = {
  gridSize: 50,
  showGrid: true,
  snapToGrid: true,
  snapToWalls: true,
  snapToObjects: true,
};

/** A new project: an empty 3000 × 2500 mm rectangular room. */
export function createEmptyProject(): ProjectDocument {
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    room: createRoom(rectangleRoom(3000, 2500)),
    items: [],
    view: { ...DEFAULT_VIEW },
  };
}

export function footprint(item: Pick<PlacedItem, "x" | "y" | "width" | "depth" | "rotation">): OrientedRect {
  return { center: { x: item.x, y: item.y }, width: item.width, depth: item.depth, rotation: item.rotation };
}

export function itemCorners(item: PlacedItem) {
  return corners(footprint(item));
}

/** Vertical extent [bottom, top] of an item above the floor. */
export function verticalRange(item: Pick<PlacedItem, "elevation" | "height">): [number, number] {
  return [item.elevation, item.elevation + item.height];
}
