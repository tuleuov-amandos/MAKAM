import {
  angleDifference,
  axes,
  corners,
  dot,
  type KitchenSettings,
  type OrientedRect,
  type PlacedItem,
  type Point,
} from "@makam/domain";

/**
 * Parts drawn over runs of cabinets: countertop, plinth and cornice.
 *
 * A run is a row of cabinets standing side by side: the same rotation, backs
 * on one line, touching each other (gaps up to RUN_GAP_TOLERANCE). These are
 * planning shapes for the plan and 3D view from the user's kitchen settings —
 * not production parts. Pieces, joints and cut-outs (sink, hob) are worked out
 * by the calculation engine (Этап 3).
 */
export const RUN_GAP_TOLERANCE = 2;
/** Plinth board thickness used only to draw it, mm. */
export const VISUAL_PLINTH_THICKNESS = 16;

export type KitchenPartKind = "countertop" | "plinth" | "cornice";

export interface KitchenPart {
  kind: KitchenPartKind;
  /** Footprint on the plan; `width` runs along the cabinets. */
  rect: OrientedRect;
  /** Height of the bottom above the floor and the part's own height, mm. */
  bottom: number;
  height: number;
}

interface Run {
  rotation: number;
  u: Point;
  v: Point;
  /** Back line: distance along v from the origin. */
  back: number;
  /** Extent along u. */
  from: number;
  to: number;
  depth: number;
  items: PlacedItem[];
}

function runsOf(items: readonly PlacedItem[], sameLevel: (a: PlacedItem, b: PlacedItem) => boolean): Run[] {
  const runs: Run[] = [];
  const placed = items
    .map((item) => {
      const rect = { center: { x: item.x, y: item.y }, width: item.width, depth: item.depth, rotation: item.rotation };
      const { u, v } = axes(rect);
      const c = dot(rect.center, u);
      return { item, u, v, from: c - item.width / 2, to: c + item.width / 2, back: dot(rect.center, v) - item.depth / 2 };
    })
    .sort((a, b) => a.from - b.from);

  for (const p of placed) {
    const run = runs.find(
      (r) =>
        angleDifference(r.rotation, p.item.rotation) < 0.5 &&
        Math.abs(r.back - p.back) <= 1 &&
        sameLevel(r.items[0]!, p.item) &&
        p.from <= r.to + RUN_GAP_TOLERANCE &&
        p.to >= r.from - RUN_GAP_TOLERANCE,
    );
    if (run) {
      run.from = Math.min(run.from, p.from);
      run.to = Math.max(run.to, p.to);
      run.depth = Math.max(run.depth, p.item.depth);
      run.items.push(p.item);
    } else {
      runs.push({ rotation: p.item.rotation, u: p.u, v: p.v, back: p.back, from: p.from, to: p.to, depth: p.item.depth, items: [p.item] });
    }
  }
  return runs;
}

/** A part along a run: from the back line `offset` mm forward, `depth` deep. */
function partOnRun(kind: KitchenPartKind, run: Run, offset: number, depth: number, bottom: number, height: number): KitchenPart {
  const along = (run.from + run.to) / 2;
  const across = run.back + offset + depth / 2;
  const center = { x: run.u.x * along + run.v.x * across, y: run.u.y * along + run.v.y * across };
  return { kind, rect: { center, width: run.to - run.from, depth, rotation: run.rotation }, bottom, height };
}

function interval(points: readonly Point[], axis: Point): [number, number] {
  const values = points.map((p) => dot(p, axis));
  return [Math.min(...values), Math.max(...values)];
}

/**
 * Where two parts of one kind overlap (runs meeting in a corner), the longer
 * part is kept whole and the shorter one is cut back at that end.
 */
function trimOverlaps(parts: KitchenPart[]): KitchenPart[] {
  const kept: KitchenPart[] = [];
  for (const part of [...parts].sort((a, b) => b.rect.width - a.rect.width)) {
    const { u, v } = axes(part.rect);
    let [from, to] = interval(corners(part.rect), u);
    const [vFrom, vTo] = interval(corners(part.rect), v);
    for (const other of kept) {
      if (other.kind !== part.kind) continue;
      const oc = corners(other.rect);
      const [ou0, ou1] = interval(oc, u);
      const [ov0, ov1] = interval(oc, v);
      if (Math.min(vTo, ov1) - Math.max(vFrom, ov0) < 0.5) continue;
      if (Math.min(to, ou1) - Math.max(from, ou0) < 0.5) continue;
      if (ou0 <= from + 0.5) from = Math.max(from, ou1);
      else if (ou1 >= to - 0.5) to = Math.min(to, ou0);
    }
    if (to - from < 1) continue;
    const shift = (from + to) / 2 - dot(part.rect.center, u);
    kept.push({
      ...part,
      rect: {
        ...part.rect,
        center: { x: part.rect.center.x + u.x * shift, y: part.rect.center.y + u.y * shift },
        width: to - from,
      },
    });
  }
  return kept;
}

const top = (i: PlacedItem) => i.elevation + i.height;

/**
 * Countertop, plinth and cornice for the cabinets in `items`, by the kitchen
 * settings. Only cabinets from the library count (plain boxes and appliances
 * are left alone):
 * - countertop: on base cabinets with the same top; as deep as the run plus
 *   the overhang, starting at the wall side;
 * - plinth: under base and tall cabinets standing on legs (elevation > 0),
 *   from the floor to their bottom, set back from the fronts;
 * - cornice: on top of wall and tall cabinets with the same top, as deep as the run.
 */
export function kitchenParts(items: readonly PlacedItem[], settings: KitchenSettings): KitchenPart[] {
  const cabinets = items.filter((i) => i.config !== null);
  const parts: KitchenPart[] = [];

  if (settings.countertop.enabled) {
    const base = cabinets.filter((i) => i.kind === "base");
    for (const run of runsOf(base, (a, b) => Math.abs(top(a) - top(b)) <= 1)) {
      const t = top(run.items[0]!);
      parts.push(partOnRun("countertop", run, 0, run.depth + settings.countertop.overhang, t, settings.countertop.thickness));
    }
  }

  if (settings.plinth.enabled) {
    const standing = cabinets.filter((i) => (i.kind === "base" || i.kind === "tall") && i.elevation > 0);
    for (const run of runsOf(standing, (a, b) => a.elevation === b.elevation)) {
      const offset = run.depth - settings.plinth.setback - VISUAL_PLINTH_THICKNESS;
      if (offset < 0) continue;
      parts.push(partOnRun("plinth", run, offset, VISUAL_PLINTH_THICKNESS, 0, run.items[0]!.elevation));
    }
  }

  if (settings.cornice.enabled) {
    const upper = cabinets.filter((i) => i.kind === "wall" || i.kind === "tall");
    // Wall and tall cabinets differ in depth, so only cabinets of one depth form a cornice run.
    for (const run of runsOf(upper, (a, b) => Math.abs(top(a) - top(b)) <= 1 && a.depth === b.depth)) {
      parts.push(partOnRun("cornice", run, 0, run.depth, top(run.items[0]!), settings.cornice.height));
    }
  }

  return trimOverlaps(parts);
}
