import { z } from "zod";

/**
 * Production settings: how the workshop builds cabinets. Every value is
 * entered by the technologist (stored in the database); the code has no
 * defaults for them, so nothing about production is guessed. Lengths are
 * whole millimetres. Material, edge band and hardware fields are ids from the
 * catalogues (also in the database).
 */
const mm = z.number().int().min(0).max(10_000);
const id = z.string().min(1).max(64);

export const ASSEMBLY_SCHEMES = ["between-sides", "sides-on-bottom"] as const;
export const BASE_TOPS = ["rails", "full"] as const;
export const BACK_MODES = ["overlay", "groove"] as const;

export const productionSettingsSchema = z.object({
  materials: z.object({
    /** Carcass: sides, bottom, top, rails, shelves. */
    carcass: id,
    /** Back panel (e.g. ХДФ). */
    back: id,
    /** Fronts: doors, drawer fronts, lift-up fronts. */
    front: id,
    /** Drawer box sides, front and back. */
    drawerBox: id,
    /** Drawer bottom. */
    drawerBottom: id,
    worktop: id,
    plinth: id,
  }),
  edges: z.object({
    /** Edges seen from the front (front edges of carcass parts and shelves, top edges of drawer boxes). */
    visible: id,
    /** Other carcass edges; null — not edged. */
    hidden: id.nullable(),
    /** All four edges of fronts; null — fronts are not edged (e.g. painted MDF). */
    front: id.nullable(),
  }),
  hardware: z.object({
    hinge: id,
    /** Drawer runners (a set per drawer; the length is chosen from `drawer.slideLengths`). */
    slide: id,
    leg: id,
    shelfSupport: id,
    /** One per front; null — handles are not part of the order. */
    handle: id.nullable(),
    /** Lift mechanism for lift-up fronts. */
    lift: id,
  }),
  /**
   * between-sides: bottom and top stand between the sides (sides are the full height);
   * sides-on-bottom: bottom (and a full top) cover the sides (full width).
   */
  assembly: z.enum(ASSEMBLY_SCHEMES),
  /** Top of base cabinets: two rails (царги) or a full top panel. Wall and tall cabinets always have a full top. */
  baseTop: z.object({ kind: z.enum(BASE_TOPS), railWidth: mm.min(1) }),
  back: z.object({
    /** overlay: nailed on the back of the carcass; groove: set into a groove in sides, bottom and top. */
    mode: z.enum(BACK_MODES),
    /** overlay: how far the back stays inside the outer edges on each side. */
    inset: mm,
    /** groove: depth of the groove, and total clearance in it per direction. */
    grooveDepth: mm,
    grooveClearance: mm,
  }),
  /** Gap per front in each direction (shared between neighbouring fronts). */
  frontGap: mm,
  shelf: z.object({
    /** How much shallower than the sides a shelf is. */
    depthSetback: mm,
    /** How much narrower than the inner width a shelf is. */
    widthClearance: mm,
    supportsPerShelf: z.number().int().min(0).max(20),
  }),
  /** Hinges per door by door height: the first rule with upToHeight ≥ door height. */
  hinges: z
    .array(z.object({ upToHeight: mm.min(1), count: z.number().int().min(1).max(10) }))
    .min(1)
    .max(10),
  drawer: z.object({
    /** Runner lengths the workshop uses; the longest that fits is chosen. */
    slideLengths: z.array(mm.min(1)).min(1).max(20),
    /** Free space behind the runner inside the carcass. */
    rearClearance: mm,
    /** Inner width minus outer width of the drawer box (both sides together). */
    sideClearance: mm,
    /** Drawer front height minus drawer box height. */
    heightReduction: mm,
  }),
  legs: z.object({
    count: z.number().int().min(0).max(20),
    /** Cabinets this wide or wider get `wideCount` legs. */
    wideFrom: mm.min(1),
    wideCount: z.number().int().min(0).max(20),
  }),
  /** Gap between the floor and the plinth board. */
  plinth: z.object({ floorClearance: mm }),
  /** Extra edge band length added per edged side, for trimming. */
  edgeAllowance: mm,
  /** Cutting (Этап 4); without it the cutting layout is not made. */
  cutting: z
    .object({
      /** Saw kerf. */
      kerf: mm.max(20),
      /** Trimmed off each sheet edge. */
      trim: mm.max(100),
      /** Cut parts smaller by the thickness of their edge band (rounded to whole mm). */
      subtractEdgeThickness: z.boolean(),
    })
    .optional(),
});

export type ProductionSettings = z.infer<typeof productionSettingsSchema>;

/** Catalogue entries the engine needs (from the database). */
export interface MaterialInfo {
  id: string;
  name: string;
  /** Sheet thickness, mm. */
  thickness: number;
  /** Sheet size for cutting, mm; null if not set. */
  sheetLength: number | null;
  sheetWidth: number | null;
  /** Grain direction: parts are not turned when cutting. */
  grain: boolean;
}

export interface EdgeBandInfo {
  id: string;
  name: string;
  /** Tenths of a millimetre. */
  thicknessTenthMm: number;
}

export interface HardwareInfo {
  id: string;
  name: string;
  unit: string;
}

export interface Catalogue {
  materials: readonly MaterialInfo[];
  edgeBands: readonly EdgeBandInfo[];
  hardware: readonly HardwareInfo[];
}
