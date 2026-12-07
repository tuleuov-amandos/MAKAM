import { z } from "zod";
import { corners, type OrientedRect } from "./geometry";
import { createRoom, rectangleRoom, type Room } from "./room";

/**
 * The project document: everything about one kitchen design, stored as
 * versioned JSON (Project.document in the database). All lengths are integer
 * millimetres. Bump PROJECT_SCHEMA_VERSION and add a migration in
 * migrations.ts whenever this format changes.
 */
export const PROJECT_SCHEMA_VERSION = 6;

/** Placement layer of an item: decides height defaults and which items can collide. */
export const ITEM_KINDS = [
  "base",
  "wall",
  "tall",
  "appliance",
  "panel",
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/**
 * How the front of a cabinet is divided (what the customer sees). This is the
 * appearance only: hinge, runner and front-size calculations are stage 3.
 * - door-left / door-right: one door, hinged on that side (seen from the front);
 * - double-door: two equal doors;
 * - drawers: `drawerCount` equal drawer fronts, stacked;
 * - lift-up: one front opening upwards;
 * - open: no front (open shelving).
 */
export const FRONT_LAYOUTS = [
  "door-left",
  "door-right",
  "double-door",
  "drawers",
  "lift-up",
  "open",
] as const;
export type FrontLayout = (typeof FRONT_LAYOUTS)[number];

export const MAX_DRAWERS = 6;
export const MAX_SHELVES = 10;

/**
 * Parameters of a cabinet created from the cabinet library (stage 2+).
 * Finishes are ids from the finish catalogue; null means "the project default".
 */
export interface CabinetConfig {
  front: FrontLayout;
  /** Used when front = "drawers"; 1…MAX_DRAWERS. */
  drawerCount: number;
  /** Visible shelves inside (shown when the front is open); 0…MAX_SHELVES. */
  shelves: number;
  frontFinish: string | null;
  carcassFinish: string | null;
  /**
   * Blind corner cabinet (глухой угол): the part of the width on `side` (as
   * seen from the front) is hidden behind the neighbouring run and has no
   * front; null for an ordinary cabinet.
   */
  blind: BlindCorner | null;
}

export interface BlindCorner {
  side: "left" | "right";
  width: number;
}

/**
 * Parts of the kitchen drawn over runs of cabinets: a countertop on base
 * cabinets, a plinth under base and tall cabinets, a cornice on wall
 * cabinets. The sizes are planning values for the plan and 3D view, edited by
 * the user; production sizes come from the calculation engine (Этап 3).
 */
export interface KitchenSettings {
  countertop: {
    enabled: boolean;
    /** Thickness, mm. */
    thickness: number;
    /** How far it reaches past the cabinet fronts, mm. */
    overhang: number;
    /** Finish id from the finish catalogue. */
    finish: string;
  };
  plinth: {
    enabled: boolean;
    /** Distance from the cabinet fronts back to the plinth face, mm. */
    setback: number;
  };
  cornice: {
    enabled: boolean;
    /** Height of the strip on top of wall cabinets, mm. */
    height: number;
  };
}

/** Project-wide default finishes (ids from the finish catalogue). */
export interface ProjectFinishes {
  front: string;
  carcass: string;
}

/**
 * An item placed on the plan. A plain item (catalogId = null, config = null)
 * is a dimensioned box (габаритный модуль). A cabinet from the cabinet library
 * has a catalogId and a config; production rules arrive with the calculation
 * engine (stage 3).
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
  /** Cabinet parameters; null for a plain box or an appliance. */
  config: CabinetConfig | null;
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
  finishes: ProjectFinishes;
  kitchen: KitchenSettings;
  calculation: CalculationAdjustments;
  quote: QuoteChoices;
}

/**
 * The user's choices for the quick price by the company's tariffs (v5). The
 * tariffs live in the price list; here only what this project uses.
 */
export interface QuoteChoices {
  /** Sheet materials and waste share of this project for the estimate by area; null fields — from the price list. */
  estimate: ProjectEstimate;
  /** Tariff material id (e.g. «МДФ в краске»), or null until chosen. */
  materialId: string | null;
  /** Milling id, or null for standard (included). */
  millingId: string | null;
  /** Visible sides of the kitchen; one is included in the tariff. */
  visibleSides: number;
  /** Running length, mm; null = the sum of the widths of the lower cabinets. */
  length: number | null;
  /** Backlight, mm. */
  backlight: number;
  powerBlocks: number;
  /** Tariff extra id → quantity in the extra's unit (шт, пог. м, м²), up to 2 decimals. */
  extras: Record<string, number>;
}

/**
 * Manual corrections by the technologist to the calculated parts list (Этап 3).
 * The calculation itself is not stored: it is recomputed from the design and
 * the production settings, then these corrections are applied on top.
 */
export interface CalculationAdjustments {
  /** By part key (see calculation-engine): changed sizes or quantity, or the part left out. */
  overrides: Record<string, PartOverride>;
  /** Parts added by hand (e.g. a filler strip). */
  extraParts: ExtraPart[];
  /** Hardware added by hand. */
  extraHardware: ExtraHardware[];
}

export interface PartOverride {
  length?: number;
  width?: number;
  quantity?: number;
  excluded?: boolean;
}

export interface ExtraPart {
  id: string;
  name: string;
  materialId: string;
  length: number;
  width: number;
  quantity: number;
}

export interface ExtraHardware {
  id: string;
  hardwareId: string;
  quantity: number;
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

const finishId = z.string().min(1).max(64);

export const cabinetConfigSchema = z.object({
  front: z.enum(FRONT_LAYOUTS),
  drawerCount: z.number().int().min(1).max(MAX_DRAWERS),
  shelves: z.number().int().min(0).max(MAX_SHELVES),
  frontFinish: finishId.nullable(),
  carcassFinish: finishId.nullable(),
  blind: z
    .object({ side: z.enum(["left", "right"]), width: positiveMm.max(10_000) })
    .nullable(),
});

export const kitchenSettingsSchema = z.object({
  countertop: z.object({
    enabled: z.boolean(),
    thickness: mm.min(10).max(200),
    overhang: mm.min(0).max(500),
    finish: finishId,
  }),
  plinth: z.object({ enabled: z.boolean(), setback: mm.min(0).max(300) }),
  cornice: z.object({ enabled: z.boolean(), height: mm.min(10).max(500) }),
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
  config: cabinetConfigSchema.nullable(),
});

const partKey = z.string().min(1).max(200);
const catalogueId = z.string().min(1).max(64);
const quantity = z.number().int().min(0).max(1000);

export const calculationAdjustmentsSchema = z.object({
  overrides: z.record(
    partKey,
    z.object({
      length: positiveMm.max(10_000).optional(),
      width: positiveMm.max(10_000).optional(),
      quantity: quantity.optional(),
      excluded: z.boolean().optional(),
    }),
  ),
  extraParts: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1).max(100),
        materialId: catalogueId,
        length: positiveMm.max(10_000),
        width: positiveMm.max(10_000),
        quantity: quantity.min(1),
      }),
    )
    .max(500),
  extraHardware: z
    .array(
      z.object({
        id: z.string().min(1),
        hardwareId: catalogueId,
        quantity: quantity.min(1),
      }),
    )
    .max(500),
});

const materialRef = z.string().min(1).max(60).nullable();

/**
 * Sheet materials of this project for the estimate by area (catalogue ids) and
 * its waste share, %. null — take the company's choice from the active price list.
 */
export const projectEstimateSchema = z.object({
  carcass: materialRef,
  front: materialRef,
  back: materialRef,
  worktop: materialRef,
  plinth: materialRef,
  wastePercent: z
    .number()
    .int("Целое число процентов")
    .min(0, "От 0 до 100")
    .max(100, "От 0 до 100")
    .nullable(),
});
export type ProjectEstimate = z.infer<typeof projectEstimateSchema>;

export const quoteChoicesSchema = z.object({
  estimate: projectEstimateSchema,
  materialId: z.string().min(1).max(60).nullable(),
  millingId: z.string().min(1).max(60).nullable(),
  visibleSides: z.number().int().min(0).max(4),
  length: positiveMm.max(100_000).nullable(),
  backlight: mm.min(0).max(100_000),
  powerBlocks: z.number().int().min(0).max(20),
  extras: z.record(
    z.string().min(1).max(60),
    z
      .number()
      .min(0)
      .max(10_000)
      .refine(
        (v) => Math.round(v * 100) === v * 100,
        "Не больше двух знаков после запятой",
      ),
  ),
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
  finishes: z.object({ front: finishId, carcass: finishId }),
  kitchen: kitchenSettingsSchema,
  calculation: calculationAdjustmentsSchema,
  quote: quoteChoicesSchema,
});

export const DEFAULT_VIEW: ViewSettings = {
  gridSize: 50,
  showGrid: true,
  snapToGrid: true,
  snapToWalls: true,
  snapToObjects: true,
};

/** Default finishes of a new project; ids from the finish catalogue (cabinet-library). */
export const DEFAULT_FINISHES: ProjectFinishes = {
  front: "white",
  carcass: "white",
};

/**
 * Starting kitchen settings: common planning sizes (a 38 mm worktop reaching
 * 40 mm past the fronts, a plinth 50 mm back from the fronts, a 60 mm
 * cornice). They only shape the picture and are edited in the project panel.
 */
export const DEFAULT_KITCHEN: KitchenSettings = {
  countertop: { enabled: true, thickness: 38, overhang: 40, finish: "oak" },
  plinth: { enabled: true, setback: 50 },
  cornice: { enabled: false, height: 60 },
};

/** A fresh copy of the starting kitchen settings. */
export function defaultKitchen(): KitchenSettings {
  return {
    countertop: { ...DEFAULT_KITCHEN.countertop },
    plinth: { ...DEFAULT_KITCHEN.plinth },
    cornice: { ...DEFAULT_KITCHEN.cornice },
  };
}

/** A new project: an empty 3000 × 2500 mm rectangular room. */
export function createEmptyProject(): ProjectDocument {
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    room: createRoom(rectangleRoom(3000, 2500)),
    items: [],
    view: { ...DEFAULT_VIEW },
    finishes: { ...DEFAULT_FINISHES },
    kitchen: defaultKitchen(),
    calculation: emptyAdjustments(),
    quote: emptyQuote(),
  };
}

/** Nothing chosen; one visible side (included in Makam's tariff). */
export function emptyQuote(): QuoteChoices {
  return {
    estimate: emptyProjectEstimate(),
    materialId: null,
    millingId: null,
    visibleSides: 1,
    length: null,
    backlight: 0,
    powerBlocks: 0,
    extras: {},
  };
}

/** Everything from the price list. */
export function emptyProjectEstimate(): ProjectEstimate {
  return {
    carcass: null,
    front: null,
    back: null,
    worktop: null,
    plinth: null,
    wastePercent: null,
  };
}

/** No manual corrections. */
export function emptyAdjustments(): CalculationAdjustments {
  return { overrides: {}, extraParts: [], extraHardware: [] };
}

export function footprint(
  item: Pick<PlacedItem, "x" | "y" | "width" | "depth" | "rotation">,
): OrientedRect {
  return {
    center: { x: item.x, y: item.y },
    width: item.width,
    depth: item.depth,
    rotation: item.rotation,
  };
}

export function itemCorners(item: PlacedItem) {
  return corners(footprint(item));
}

/** Vertical extent [bottom, top] of an item above the floor. */
export function verticalRange(
  item: Pick<PlacedItem, "elevation" | "height">,
): [number, number] {
  return [item.elevation, item.elevation + item.height];
}
