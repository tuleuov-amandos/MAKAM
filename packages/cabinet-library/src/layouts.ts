import {
  add,
  dot,
  rotationFacingAwayFrom,
  scale,
  wallsOf,
  type Opening,
  type PlacedItem,
  type ProjectDocument,
  type Wall,
} from "@makam/domain";
import { cabinetFromType, cabinetType, type CabinetType } from "./catalog";

/**
 * Starting furniture layouts ("тип кухни"): which walls get a run of
 * cabinets. This is a quick start for planning, not a design rule: the user
 * moves, resizes and replaces cabinets afterwards.
 *
 * Walls by role (all room templates start with the full-width wall from the
 * top-left corner going right):
 * - back  — wall 1 (index 0);
 * - left  — the wall that ends at the top-left corner (last wall);
 * - right — the wall that starts at the top-right corner (index 1);
 * - front — the longest wall facing the back wall (for a galley kitchen).
 */
export const KITCHEN_LAYOUTS = ["none", "straight", "corner", "u", "galley"] as const;
export type KitchenLayout = (typeof KITCHEN_LAYOUTS)[number];

export const KITCHEN_LAYOUT_INFO: Record<KitchenLayout, { name: string; description: string }> = {
  none: { name: "Без мебели", description: "Пустая комната, шкафы расставите сами" },
  straight: { name: "Прямая", description: "Шкафы в один ряд вдоль задней стены" },
  corner: { name: "Угловая (Г-образная)", description: "Шкафы буквой Г: вдоль задней и левой стены" },
  u: { name: "П-образная", description: "Шкафы буквой П: вдоль левой, задней и правой стены" },
  galley: { name: "Двухрядная", description: "Два ряда шкафов: у задней и у противоположной стены" },
};

/** Narrowest cabinet the filler adds to use up the rest of a run. */
export const MIN_FILL_WIDTH = 300;
/** Widths of filler cabinets are rounded down to this step. */
export const FILL_STEP = 50;

interface Run {
  wall: Wall;
  /** Free part of the wall, as distances from the wall's start. */
  from: number;
  to: number;
  /** Cabinet types to use first, in order; the rest are `fill`. */
  lead: readonly string[];
  fill: string;
}

export interface LayoutResult {
  doc: ProjectDocument;
  /** Uncovered pieces of runs, for the user to close with a filler or by resizing (mm, per wall). */
  gaps: { wallIndex: number; length: number }[];
}

function type(id: string): CabinetType {
  const t = cabinetType(id);
  if (!t) throw new Error(`Unknown cabinet type ${id}`);
  return t;
}

/** Span of an opening along its wall that blocks a layer between `bottom` and `top` (mm above floor). */
function blockedSpans(openings: readonly Opening[], wallIndex: number, bottom: number, top: number): [number, number][] {
  return openings
    .filter((o) => o.wallIndex === wallIndex && o.kind !== "utility")
    .filter((o) => Math.min(top, o.elevation + o.height) - Math.max(bottom, o.elevation) > 0)
    .map((o): [number, number] => [o.offset, o.offset + o.width])
    .sort((a, b) => a[0] - b[0]);
}

/** [from, to] minus the blocked spans. */
function freeSpans(from: number, to: number, blocked: readonly [number, number][]): [number, number][] {
  const result: [number, number][] = [];
  let cursor = from;
  for (const [a, b] of blocked) {
    if (b <= cursor) continue;
    if (a >= to) break;
    if (a > cursor) result.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < to) result.push([cursor, to]);
  return result;
}

function placeOnWall(t: CabinetType, wall: Wall, offset: number, width: number): PlacedItem {
  const centre = add(add(wall.start, scale(wall.direction, offset + width / 2)), scale(wall.inwardNormal, t.depth / 2));
  return { ...cabinetFromType(t, centre, rotationFacingAwayFrom(wall)), width };
}

/**
 * Fills each free span of a run with cabinets: the lead types first (when
 * they fit), then `fill` cabinets of their standard width, and finally one
 * narrower cabinet (rounded down to FILL_STEP, at least MIN_FILL_WIDTH) for
 * the rest. What is still left is reported as a gap.
 */
function fillRun(run: Run, layer: { bottom: number; top: number }, openings: readonly Opening[]) {
  const items: PlacedItem[] = [];
  const gaps: number[] = [];
  const lead = [...run.lead];
  const fill = type(run.fill);
  for (const [a, b] of freeSpans(run.from, run.to, blockedSpans(openings, run.wall.index, layer.bottom, layer.top))) {
    let at = a;
    for (;;) {
      const next = lead.length > 0 ? type(lead[0]!) : fill;
      if (b - at >= next.width) {
        items.push(placeOnWall(next, run.wall, at, next.width));
        at += next.width;
        if (lead.length > 0) lead.shift();
        continue;
      }
      if (lead.length > 0 && b - at >= fill.width) {
        // The lead cabinet does not fit here; try it in the next span.
        items.push(placeOnWall(fill, run.wall, at, fill.width));
        at += fill.width;
        continue;
      }
      const rest = Math.floor((b - at) / FILL_STEP) * FILL_STEP;
      if (rest >= MIN_FILL_WIDTH) {
        items.push(placeOnWall(fill, run.wall, at, rest));
        at += rest;
      }
      break;
    }
    if (b - at >= 1) gaps.push(Math.round(b - at));
  }
  return { items, gaps };
}

/** The longest wall facing the opposite way to `back`, if any. */
function facingWall(walls: readonly Wall[], back: Wall): Wall | undefined {
  return walls
    .filter((w) => dot(w.direction, back.direction) < -0.99)
    .sort((a, b) => b.length - a.length)[0];
}

/**
 * Adds a starting set of cabinets for the chosen layout to the document
 * (existing items are kept). Where the back run meets a side run, a blind
 * corner cabinet stands in the corner and the side run starts after the depth
 * of the back run, so the runs do not overlap.
 */
export function applyKitchenLayout(doc: ProjectDocument, layout: KitchenLayout): LayoutResult {
  if (layout === "none") return { doc, gaps: [] };
  const walls = wallsOf(doc.room);
  const back = walls[0]!;
  const right = walls[1]!;
  const left = walls[walls.length - 1]!;
  const front = facingWall(walls, back);

  const base = type("base-door");
  const wallCab = type("wall-door");
  const fridge = type("fridge");
  const fridgeBlock = fridge.width;

  const useLeft = layout === "corner" || layout === "u";
  const useRight = layout === "u";
  const useFront = layout === "galley" && front !== undefined;

  // The fridge stands at the free end of the layout.
  const fridgeWall = useRight ? right : back;
  const fridgeAtEnd = fridgeWall.length >= fridgeBlock + 2 * base.width;

  const items: PlacedItem[] = [];
  const gaps: LayoutResult["gaps"] = [];

  const baseLayer = { bottom: base.elevation, top: base.elevation + base.height };
  const wallLayer = { bottom: wallCab.elevation, top: wallCab.elevation + wallCab.height };

  // Blind corner cabinets (глухой угол) where the back run meets a side run:
  // their blind part goes under (behind) the side run. Skipped where a door
  // or window takes that part of the wall.
  const corner = (typeId: string, layer: { bottom: number; top: number }, side: "left" | "right", end: number) => {
    const t = type(typeId);
    const at = side === "left" ? 0 : end - t.width;
    if (at < 0) return null;
    const free = freeSpans(at, at + t.width, blockedSpans(doc.room.openings, back.index, layer.bottom, layer.top));
    if (free.length !== 1 || free[0]![0] !== at || free[0]![1] !== at + t.width) return null;
    const item = placeOnWall(t, back, at, t.width);
    return { item: { ...item, config: { ...item.config!, blind: { side, width: t.blind!.width } } }, width: t.width };
  };

  const backTo = back.length - (fridgeAtEnd && fridgeWall === back ? fridgeBlock : 0);
  const layers = [
    { layer: baseLayer, fill: "base-door", corner: "base-corner", sideClear: base.depth },
    { layer: wallLayer, fill: "wall-door", corner: "wall-corner", sideClear: wallCab.depth },
  ];
  for (const l of layers) {
    const isBase = l.fill === "base-door";
    // Back run, with corner cabinets at the ends that meet a side run.
    let from = 0;
    let to = backTo;
    if (useLeft) {
      const c = corner(l.corner, l.layer, "left", to);
      if (c) {
        items.push(c.item);
        from = c.width;
      }
    }
    if (useRight) {
      const c = corner(l.corner, l.layer, "right", to);
      if (c && to - c.width >= from) {
        items.push(c.item);
        to -= c.width;
      }
    }
    const runs: { wall: Wall; from: number; to: number; lead: string[] }[] = [
      { wall: back, from, to, lead: isBase ? ["base-sink", "base-drawers"] : [] },
    ];
    // Side runs stop short of the corner by the depth of the back run's cabinets.
    if (useLeft) runs.push({ wall: left, from: 0, to: left.length - l.sideClear, lead: [] });
    if (useRight) {
      runs.push({
        wall: right,
        from: l.sideClear,
        to: right.length - (fridgeAtEnd && fridgeWall === right ? fridgeBlock : 0),
        lead: [],
      });
    }
    if (useFront && front) runs.push({ wall: front, from: 0, to: front.length, lead: [] });

    for (const r of runs) {
      const result = fillRun({ ...r, fill: l.fill }, l.layer, doc.room.openings);
      items.push(...result.items);
      if (isBase) gaps.push(...result.gaps.map((length) => ({ wallIndex: r.wall.index, length })));
    }
  }

  if (fridgeAtEnd) {
    const at = fridgeWall.length - fridgeBlock;
    const free = freeSpans(at, fridgeWall.length, blockedSpans(doc.room.openings, fridgeWall.index, 0, fridge.height));
    if (free.length === 1 && free[0]![0] === at && free[0]![1] === fridgeWall.length) {
      items.push(placeOnWall(fridge, fridgeWall, at, fridge.width));
    } else {
      gaps.push({ wallIndex: fridgeWall.index, length: fridgeBlock });
    }
  }

  return { doc: { ...doc, items: [...doc.items, ...items] }, gaps: gaps.filter((g) => g.length > 0) };
}
