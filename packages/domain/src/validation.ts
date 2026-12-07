import {
  EPSILON_MM,
  add,
  overlapDepth,
  pointInPolygon,
  scale,
} from "./geometry";
import {
  footprint,
  itemCorners,
  verticalRange,
  type PlacedItem,
  type ProjectDocument,
} from "./project";
import { validateRoom, wallsOf, type Opening } from "./room";

export type IssueSeverity = "error" | "warning";

export interface Issue {
  code: "room_invalid" | "collision" | "outside_room" | "blocks_opening";
  severity: IssueSeverity;
  message: string;
  itemIds: string[];
}

/** True when two items overlap on the plan AND in height (wall cabinets above base ones are fine). */
export function itemsCollide(a: PlacedItem, b: PlacedItem): boolean {
  const [ab, at] = verticalRange(a);
  const [bb, bt] = verticalRange(b);
  if (Math.min(at, bt) - Math.max(ab, bb) <= EPSILON_MM) return false;
  return overlapDepth(footprint(a), footprint(b)) > EPSILON_MM;
}

/** All colliding pairs of items. O(n²): fine for kitchen-sized projects (< 500 items). */
export function findCollisions(
  items: readonly PlacedItem[],
): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (itemsCollide(items[i]!, items[j]!))
        pairs.push([items[i]!.id, items[j]!.id]);
    }
  }
  return pairs;
}

export function isInsideRoom(
  item: PlacedItem,
  vertices: ProjectDocument["room"]["vertices"],
): boolean {
  return itemCorners(item).every((c) => pointInPolygon(c, vertices));
}

/**
 * Does the item stand in front of the opening? Checks the opening's span on
 * its wall against the item footprint and the vertical ranges.
 */
export function blocksOpening(
  item: PlacedItem,
  opening: Opening,
  doc: ProjectDocument,
): boolean {
  const wall = wallsOf(doc.room)[opening.wallIndex];
  if (!wall) return false;
  const [ib, it] = verticalRange(item);
  const ob = opening.elevation;
  const ot = opening.elevation + opening.height;
  if (Math.min(it, ot) - Math.max(ib, ob) <= EPSILON_MM) return false;
  // Zone in front of the opening, as deep as the item would need to touch the wall.
  const start = add(wall.start, scale(wall.direction, opening.offset));
  const center = add(start, scale(wall.direction, opening.width / 2));
  const zoneDepth = 50;
  const zone = {
    center: add(center, scale(wall.inwardNormal, zoneDepth / 2)),
    width: opening.width,
    depth: zoneDepth,
    rotation: (Math.atan2(wall.direction.y, wall.direction.x) * 180) / Math.PI,
  };
  return overlapDepth(footprint(item), zone) > EPSILON_MM;
}

const OPENING_NAMES: Record<Opening["kind"], string> = {
  window: "окно",
  door: "дверь",
  utility: "точку коммуникаций",
};

/** All problems in a project: room errors, collisions, items outside the room, blocked openings. */
export function validateProject(doc: ProjectDocument): Issue[] {
  const issues: Issue[] = validateRoom(doc.room).map((message) => ({
    code: "room_invalid",
    severity: "error",
    message,
    itemIds: [],
  }));
  if (issues.length > 0) return issues;
  const byId = new Map(doc.items.map((i) => [i.id, i]));
  for (const [a, b] of findCollisions(doc.items)) {
    issues.push({
      code: "collision",
      severity: "error",
      message: `«${byId.get(a)!.name}» пересекается с «${byId.get(b)!.name}»`,
      itemIds: [a, b],
    });
  }
  for (const item of doc.items) {
    if (!isInsideRoom(item, doc.room.vertices)) {
      issues.push({
        code: "outside_room",
        severity: "error",
        message: `«${item.name}» выходит за пределы помещения`,
        itemIds: [item.id],
      });
    }
    for (const o of doc.room.openings) {
      // Utility points are meant to be behind cabinets (sink, oven); only doors and windows block.
      if (o.kind !== "utility" && blocksOpening(item, o, doc)) {
        issues.push({
          code: "blocks_opening",
          severity: "warning",
          message: `«${item.name}» перекрывает ${OPENING_NAMES[o.kind]}`,
          itemIds: [item.id],
        });
      }
    }
  }
  return issues;
}
