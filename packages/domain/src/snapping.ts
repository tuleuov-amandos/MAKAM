import {
  EPSILON_MM,
  add,
  angleDifference,
  dot,
  normalizeAngle,
  scale,
  sub,
  toDegrees,
  worldToLocal,
  localToWorld,
  type Point,
} from "./geometry";
import { footprint, verticalRange, type PlacedItem } from "./project";
import { wallsOf, type Room, type Wall } from "./room";

/** Which snap was applied; the editor shows matching guides. */
export type SnapGuide =
  | { type: "grid" }
  | { type: "wall"; wallIndex: number }
  | {
      type: "object";
      itemId: string;
      edge: "left" | "right" | "back" | "front";
    };

export interface SnapResult {
  x: number;
  y: number;
  rotation: number;
  guides: SnapGuide[];
}

export interface SnapOptions {
  gridSize: number;
  snapToGrid: boolean;
  snapToWalls: boolean;
  snapToObjects: boolean;
  /** How close (mm) an edge must be to snap to a wall or another item. */
  threshold: number;
}

type Pose = Pick<PlacedItem, "x" | "y" | "rotation" | "width" | "depth">;

/** Rounds a value to the nearest multiple of `step`. */
export function snapValue(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/**
 * Rotation that puts the item's back (local -y) against a wall, front facing
 * into the room: the local +y axis must equal the wall's inward normal.
 */
export function rotationFacingAwayFrom(wall: Wall): number {
  const n = wall.inwardNormal;
  // rotate((0,1), θ) = (-sin θ, cos θ) = n
  return normalizeAngle(toDegrees(Math.atan2(-n.x, n.y)));
}

/**
 * Finds the nearest wall whose inner face is within `threshold` of the item's
 * back edge and returns the pose that places the item flush against it, kept
 * within the wall's length. Returns null if no wall is close enough.
 */
export function snapToWall(
  pose: Pose,
  room: Room,
  threshold: number,
): (SnapResult & { wall: Wall }) | null {
  let best: (SnapResult & { wall: Wall; score: number }) | null = null;
  const center = { x: pose.x, y: pose.y };
  for (const wall of wallsOf(room)) {
    if (wall.length < pose.width - EPSILON_MM) continue;
    const rel = sub(center, wall.start);
    const along = dot(rel, wall.direction);
    // The item must be alongside this wall, not beyond its ends.
    if (along < -pose.width / 2 || along > wall.length + pose.width / 2)
      continue;
    const perp = dot(rel, wall.inwardNormal);
    const backGap = perp - pose.depth / 2;
    if (Math.abs(backGap) > threshold) continue;
    const rotation = rotationFacingAwayFrom(wall);
    // Keep the whole width on the wall.
    const clampedAlong = Math.min(
      Math.max(along, pose.width / 2),
      wall.length - pose.width / 2,
    );
    const placed = add(
      add(wall.start, scale(wall.direction, clampedAlong)),
      scale(wall.inwardNormal, pose.depth / 2),
    );
    const score =
      Math.abs(backGap) + angleDifference(pose.rotation, rotation) / 10;
    if (!best || score < best.score) {
      best = {
        x: placed.x,
        y: placed.y,
        rotation,
        guides: [{ type: "wall", wallIndex: wall.index }],
        wall,
        score,
      };
    }
  }
  if (!best) return null;
  const { score: _score, ...result } = best;
  return result;
}

/**
 * Aligns the item with neighbours that have the same orientation and overlap
 * vertically: abuts side edges (left/right) and aligns back edges when they are
 * within `threshold`. Works in the moving item's local frame.
 */
export function snapToObjects(
  pose: Pose & Pick<PlacedItem, "elevation" | "height">,
  others: readonly PlacedItem[],
  threshold: number,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const me = footprint(pose);
  const [bottom, top] = verticalRange(pose);
  let bestX: { delta: number; guide: SnapGuide } | null = null;
  let bestY: { delta: number; guide: SnapGuide } | null = null;
  for (const other of others) {
    if (angleDifference(other.rotation, pose.rotation) > 0.5) continue;
    const [ob, ot] = verticalRange(other);
    if (ob >= top || ot <= bottom) continue;
    const c = worldToLocal(me, { x: other.x, y: other.y });
    // Side abutment: other's right edge to my left edge, or other's left edge to my right edge.
    const rowOverlap =
      Math.abs(c.y) < (pose.depth + other.depth) / 2 - EPSILON_MM;
    if (rowOverlap) {
      const toLeft = c.x + other.width / 2 - -pose.width / 2; // >0: other's right edge is right of my left edge
      const toRight = c.x - other.width / 2 - pose.width / 2;
      for (const [delta, edge] of [
        [toLeft, "left"],
        [toRight, "right"],
      ] as const) {
        if (
          Math.abs(delta) <= threshold &&
          (!bestX || Math.abs(delta) < Math.abs(bestX.delta))
        ) {
          bestX = { delta, guide: { type: "object", itemId: other.id, edge } };
        }
      }
    }
    // Back alignment for items side by side.
    const sideBySide =
      Math.abs(c.x) <= (pose.width + other.width) / 2 + threshold;
    if (sideBySide) {
      const delta = c.y - other.depth / 2 - -pose.depth / 2;
      if (
        Math.abs(delta) <= threshold &&
        (!bestY || Math.abs(delta) < Math.abs(bestY.delta))
      ) {
        bestY = {
          delta,
          guide: { type: "object", itemId: other.id, edge: "back" },
        };
      }
    }
  }
  const localShift = { x: bestX?.delta ?? 0, y: bestY?.delta ?? 0 };
  const world = sub(localToWorld(me, localShift), me.center);
  const guides = [bestX?.guide, bestY?.guide].filter((g): g is SnapGuide =>
    Boolean(g),
  );
  return { dx: world.x, dy: world.y, guides };
}

/**
 * Full snapping pipeline used while dragging an item:
 * wall (position + rotation) → objects (abut neighbours) → grid (only when
 * nothing else snapped, so wall/object alignment is never broken by the grid).
 */
export function snapItem(
  item: PlacedItem,
  proposed: Point,
  room: Room,
  others: readonly PlacedItem[],
  options: SnapOptions,
): SnapResult {
  let pose = { ...item, x: proposed.x, y: proposed.y };
  const guides: SnapGuide[] = [];
  let wallSnapped = false;
  if (options.snapToWalls) {
    const w = snapToWall(pose, room, options.threshold);
    if (w) {
      pose = { ...pose, x: w.x, y: w.y, rotation: w.rotation };
      guides.push(...w.guides);
      wallSnapped = true;
    }
  }
  let objectSnapped = false;
  if (options.snapToObjects) {
    const o = snapToObjects(pose, others, options.threshold);
    if (o.guides.length > 0) {
      pose = { ...pose, x: pose.x + o.dx, y: pose.y + o.dy };
      guides.push(...o.guides);
      objectSnapped = true;
    }
  }
  if (options.snapToGrid && !wallSnapped && !objectSnapped) {
    pose = {
      ...pose,
      x: snapValue(pose.x, options.gridSize),
      y: snapValue(pose.y, options.gridSize),
    };
    guides.push({ type: "grid" });
  }
  return {
    x: pose.x,
    y: pose.y,
    rotation: normalizeAngle(pose.rotation),
    guides,
  };
}
