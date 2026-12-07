import type { CabinetConfig, PlacedItem } from "@makam/domain";
import type { ProductionSettings } from "./settings";

/**
 * Parts and hardware of one cabinet. Formulas (docs/CALCULATION.md):
 *
 *   T  carcass thickness, F front thickness, B back thickness, g front gap
 *   W, D, H  cabinet width, depth (footprint, fronts included), height (without legs)
 *   Dc = D − F                carcass depth (back included)
 *   Ds = Dc − B (overlay back) or Dc (back in a groove)    depth of sides, bottom, top
 *   Wi = W − 2T, Hi = H − 2T  inner width and height
 *
 * Sizes are whole millimetres; divisions round down (the remainder goes to the gaps).
 */

export type PartRole =
  | "side"
  | "bottom"
  | "top"
  | "rail"
  | "back"
  | "shelf"
  | "front"
  | "drawer-side"
  | "drawer-end"
  | "drawer-bottom"
  | "worktop"
  | "plinth"
  | "extra";

export type MaterialRole = keyof ProductionSettings["materials"];
export type HardwareRole = keyof ProductionSettings["hardware"];
export type EdgeRole = keyof ProductionSettings["edges"];

/**
 * Edges of a rectangular part: `length1`/`length2` run along the length,
 * `width1`/`width2` along the width. `length1` is the front (visible) edge
 * where a part has one.
 */
export interface PartEdges {
  length1: EdgeRole | null;
  length2: EdgeRole | null;
  width1: EdgeRole | null;
  width2: EdgeRole | null;
}

export interface CabinetPart {
  role: PartRole;
  name: string;
  material: MaterialRole;
  length: number;
  width: number;
  quantity: number;
  edges: PartEdges;
}

export interface CabinetHardware {
  hardware: HardwareRole;
  /** Variant shown with the name (e.g. runner length). */
  variant: string | null;
  quantity: number;
}

export interface CabinetResult {
  parts: CabinetPart[];
  hardware: CabinetHardware[];
  problems: string[];
}

export interface Thicknesses {
  carcass: number;
  back: number;
  front: number;
  drawerBox: number;
}

const NO_EDGES: PartEdges = { length1: null, length2: null, width1: null, width2: null };

/** Front edge visible, the other three hidden. */
const frontEdged = (s: ProductionSettings): PartEdges => ({
  length1: "visible",
  length2: s.edges.hidden ? "hidden" : null,
  width1: s.edges.hidden ? "hidden" : null,
  width2: s.edges.hidden ? "hidden" : null,
});

const allFront = (s: ProductionSettings): PartEdges =>
  s.edges.front ? { length1: "front", length2: "front", width1: "front", width2: "front" } : NO_EDGES;

/** Hinges for a door of height h: the first rule with upToHeight ≥ h. */
export function hingeCount(settings: ProductionSettings, h: number): number | null {
  const rule = [...settings.hinges].sort((a, b) => a.upToHeight - b.upToHeight).find((r) => r.upToHeight >= h);
  return rule ? rule.count : null;
}

/** Fronts as [height, width, kind] following the cabinet's front layout. */
function fronts(item: PlacedItem, config: CabinetConfig, g: number): { height: number; width: number; count: number; kind: "door" | "drawer" | "lift" }[] {
  const H = item.height;
  // A blind corner cabinet has fronts only beside its blind part.
  const Wa = item.width - (config.blind?.width ?? 0);
  switch (config.front) {
    case "open":
      return [];
    case "door-left":
    case "door-right":
      return [{ height: H - g, width: Wa - g, count: 1, kind: "door" }];
    case "double-door":
      return [{ height: H - g, width: Math.floor((Wa - 2 * g) / 2), count: 2, kind: "door" }];
    case "lift-up":
      return [{ height: H - g, width: Wa - g, count: 1, kind: "lift" }];
    case "drawers": {
      const n = config.drawerCount;
      return [{ height: Math.floor((H - n * g) / n), width: Wa - g, count: n, kind: "drawer" }];
    }
  }
}

export function cabinetParts(item: PlacedItem, config: CabinetConfig, s: ProductionSettings, t: Thicknesses): CabinetResult {
  const parts: CabinetPart[] = [];
  const hardware: CabinetHardware[] = [];
  const problems: string[] = [];
  const { width: W, depth: D, height: H } = item;
  const T = t.carcass;
  const g = s.frontGap;

  const Dc = D - t.front;
  const Ds = Dc - (s.back.mode === "overlay" ? t.back : 0);
  const Wi = W - 2 * T;
  const Hi = H - 2 * T;
  if (Wi <= 0 || Hi <= 0 || Ds <= 0) {
    return { parts, hardware, problems: ["Шкаф слишком мал для толщины материала"] };
  }

  const between = s.assembly === "between-sides";
  const fullTop = item.kind !== "base" || s.baseTop.kind === "full";

  // Sides: between-sides — full height; sides-on-bottom — minus the bottom and a full top.
  const sideH = between ? H : H - T - (fullTop ? T : 0);
  parts.push({ role: "side", name: "Боковина", material: "carcass", length: sideH, width: Ds, quantity: 2, edges: frontEdged(s) });
  // Bottom and a full top: between the sides (Wi) or covering them (W).
  const across = between ? Wi : W;
  parts.push({ role: "bottom", name: "Дно", material: "carcass", length: across, width: Ds, quantity: 1, edges: frontEdged(s) });
  if (fullTop) {
    parts.push({ role: "top", name: "Крыша", material: "carcass", length: across, width: Ds, quantity: 1, edges: frontEdged(s) });
  } else {
    // Rails always stand between the sides.
    parts.push({ role: "rail", name: "Царга", material: "carcass", length: Wi, width: s.baseTop.railWidth, quantity: 2, edges: frontEdged(s) });
  }

  // Back: overlay — outer size minus the inset on each side; groove — inner size plus both grooves minus clearance.
  const back =
    s.back.mode === "overlay"
      ? { length: H - 2 * s.back.inset, width: W - 2 * s.back.inset }
      : { length: Hi + 2 * s.back.grooveDepth - s.back.grooveClearance, width: Wi + 2 * s.back.grooveDepth - s.back.grooveClearance };
  parts.push({ role: "back", name: "Задняя стенка", material: "back", ...back, quantity: 1, edges: NO_EDGES });

  if (config.front !== "drawers" && config.shelves > 0) {
    parts.push({
      role: "shelf",
      name: "Полка",
      material: "carcass",
      length: Wi - s.shelf.widthClearance,
      width: Ds - s.shelf.depthSetback,
      quantity: config.shelves,
      edges: frontEdged(s),
    });
    if (s.shelf.supportsPerShelf > 0) {
      hardware.push({ hardware: "shelfSupport", variant: null, quantity: config.shelves * s.shelf.supportsPerShelf });
    }
  }

  for (const f of fronts(item, config, g)) {
    if (f.height <= 0 || f.width <= 0) {
      problems.push("Фасад не помещается: шкаф слишком мал для зазоров");
      continue;
    }
    const name = f.kind === "drawer" ? "Фасад ящика" : f.kind === "lift" ? "Фасад подъёмный" : "Фасад";
    parts.push({ role: "front", name, material: "front", length: f.height, width: f.width, quantity: f.count, edges: allFront(s) });
    if (s.hardware.handle) hardware.push({ hardware: "handle", variant: null, quantity: f.count });
    if (f.kind === "door") {
      const n = hingeCount(s, f.height);
      if (n === null) problems.push(`Нет правила петель для двери высотой ${f.height} мм`);
      else hardware.push({ hardware: "hinge", variant: null, quantity: n * f.count });
    }
    if (f.kind === "lift") hardware.push({ hardware: "lift", variant: null, quantity: 1 });
    if (f.kind === "drawer") drawerBoxes(f.height, f.count, Wi, Ds, s, t, parts, hardware, problems);
  }

  if ((item.kind === "base" || item.kind === "tall") && item.elevation > 0) {
    const legs = W >= s.legs.wideFrom ? s.legs.wideCount : s.legs.count;
    if (legs > 0) hardware.push({ hardware: "leg", variant: null, quantity: legs });
  }

  return { parts, hardware, problems };
}

/**
 * Drawer boxes behind `count` drawer fronts of height `frontH`:
 *   runner length L = the longest of slideLengths with L ≤ Ds − rearClearance
 *   box outer width Wb = Wi − sideClearance, box height hb = frontH − heightReduction
 *   sides 2 × (L × hb); front and back 2 × ((Wb − 2·Td) × hb); bottom (Wb × L)
 */
function drawerBoxes(
  frontH: number,
  count: number,
  Wi: number,
  Ds: number,
  s: ProductionSettings,
  t: Thicknesses,
  parts: CabinetPart[],
  hardware: CabinetHardware[],
  problems: string[],
) {
  const L = Math.max(0, ...s.drawer.slideLengths.filter((l) => l <= Ds - s.drawer.rearClearance));
  if (L === 0) {
    problems.push(`Направляющие не помещаются: глубина корпуса ${Ds} мм`);
    return;
  }
  const Wb = Wi - s.drawer.sideClearance;
  const hb = frontH - s.drawer.heightReduction;
  const end = Wb - 2 * t.drawerBox;
  if (hb <= 0 || end <= 0) {
    problems.push("Ящик не помещается: проверьте зазоры ящика");
    return;
  }
  const top: PartEdges = { length1: "visible", length2: null, width1: null, width2: null };
  parts.push({ role: "drawer-side", name: "Боковина ящика", material: "drawerBox", length: L, width: hb, quantity: 2 * count, edges: top });
  parts.push({ role: "drawer-end", name: "Передняя/задняя стенка ящика", material: "drawerBox", length: end, width: hb, quantity: 2 * count, edges: top });
  parts.push({ role: "drawer-bottom", name: "Дно ящика", material: "drawerBottom", length: Wb, width: L, quantity: count, edges: NO_EDGES });
  hardware.push({ hardware: "slide", variant: `${L} мм`, quantity: count });
}
