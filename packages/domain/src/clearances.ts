import {
  add,
  EPSILON_MM,
  localToWorld,
  pointInPolygon,
  rayToPolygon,
  rotate,
  scale,
  type Point,
} from "./geometry";
import {
  footprint,
  itemCorners,
  verticalRange,
  type PlacedItem,
} from "./project";
import type { Room } from "./room";

export type ItemSide = "left" | "right" | "front" | "back";

export interface Clearance {
  side: ItemSide;
  /** Middle of the item's side, where the measurement starts. */
  from: Point;
  to: Point;
  distance: number;
  /** What the measurement ends at. */
  target: "wall" | "item";
}

const SIDES: { side: ItemSide; local: (i: PlacedItem) => Point; dir: Point }[] =
  [
    {
      side: "left",
      local: (i) => ({ x: -i.width / 2, y: 0 }),
      dir: { x: -1, y: 0 },
    },
    {
      side: "right",
      local: (i) => ({ x: i.width / 2, y: 0 }),
      dir: { x: 1, y: 0 },
    },
    {
      side: "front",
      local: (i) => ({ x: 0, y: i.depth / 2 }),
      dir: { x: 0, y: 1 },
    },
    {
      side: "back",
      local: (i) => ({ x: 0, y: -i.depth / 2 }),
      dir: { x: 0, y: -1 },
    },
  ];

/**
 * Free distance from the middle of each side of `item`, perpendicular to that
 * side, to the nearest wall or to another item at an overlapping height (a
 * wall cabinet does not limit the space in front of a base cabinet on the
 * plan). Sides that touch something (distance < 1 mm) or point out of the
 * room are left out.
 */
export function itemClearances(
  item: PlacedItem,
  room: Pick<Room, "vertices">,
  others: readonly PlacedItem[],
): Clearance[] {
  const rect = footprint(item);
  const [bottom, top] = verticalRange(item);
  const obstacles = others.filter((o) => {
    if (o.id === item.id) return false;
    const [ob, ot] = verticalRange(o);
    return Math.min(top, ot) - Math.max(bottom, ob) > EPSILON_MM;
  });
  const result: Clearance[] = [];
  for (const s of SIDES) {
    const from = localToWorld(rect, s.local(item));
    const dir = rotate(s.dir, item.rotation);
    if (!pointInPolygon(from, room.vertices)) continue;
    let distance = rayToPolygon(from, dir, room.vertices);
    let target: Clearance["target"] = "wall";
    if (
      distance === null ||
      !pointInPolygon(add(from, scale(dir, distance / 2)), room.vertices)
    )
      continue;
    for (const o of obstacles) {
      const corners = itemCorners(o);
      // Touching (or overlapping) this neighbour on this side: no free space.
      if (pointInPolygon(add(from, dir), corners)) {
        distance = 0;
        break;
      }
      const d = rayToPolygon(from, dir, corners);
      if (d !== null && d < distance) {
        distance = d;
        target = "item";
      }
    }
    if (distance < 1) continue;
    result.push({
      side: s.side,
      from,
      to: add(from, scale(dir, distance)),
      distance,
      target,
    });
  }
  return result;
}
