import { add, outerOutline, scale, wallsOf, type Opening, type Point, type ProjectDocument } from "@makam/domain";

/**
 * Plan → 3D geometry for the room, independent of Three.js so it can be
 * unit-tested. All values are millimetres in plan coordinates; the 3D view
 * maps plan (x, y) to world (x, z) and height to world y.
 */

/** A vertical prism: a convex plan polygon extruded from `bottom` to `top` above the floor. */
export interface WallPiece {
  wallIndex: number;
  polygon: Point[];
  bottom: number;
  top: number;
}

/** A window pane in the middle of the wall thickness. */
export interface Pane {
  wallIndex: number;
  /** Centre of the pane on the plan. */
  center: Point;
  /** Direction along the wall (unit vector). */
  direction: Point;
  width: number;
  bottom: number;
  top: number;
}

export interface WallInfo {
  index: number;
  /** Middle of the inner surface. */
  middle: Point;
  /** Unit normal pointing out of the room. */
  outward: Point;
}

export interface RoomGeometry {
  pieces: WallPiece[];
  panes: Pane[];
  walls: WallInfo[];
}

/** [from, to] intervals along a wall that an opening cuts through, clamped to the wall. */
function openingSpan(o: Opening, length: number): [number, number] {
  return [Math.max(0, o.offset), Math.min(length, o.offset + o.width)];
}

export function roomGeometry(doc: Pick<ProjectDocument, "room">): RoomGeometry {
  const { room } = doc;
  const walls = wallsOf(room);
  const outer = outerOutline(room);
  const pieces: WallPiece[] = [];
  const panes: Pane[] = [];

  walls.forEach((wall, i) => {
    const n = walls.length;
    const innerStart = room.vertices[i]!;
    const innerEnd = room.vertices[(i + 1) % n]!;
    const outerStart = outer[i]!;
    const outerEnd = outer[(i + 1) % n]!;
    const outward = scale(wall.inwardNormal, -1);
    const L = wall.length;

    // Points on the inner and outer face at a distance `s` along the wall.
    // The wall ends use the real (mitred) corners; cuts in between are square.
    const innerAt = (s: number) => (s <= 0 ? innerStart : s >= L ? innerEnd : add(innerStart, scale(wall.direction, s)));
    const outerAt = (s: number) =>
      s <= 0 ? outerStart : s >= L ? outerEnd : add(innerAt(s), scale(outward, room.wallThickness));
    const quad = (a: number, b: number): Point[] => [innerAt(a), innerAt(b), outerAt(b), outerAt(a)];

    const holes = room.openings
      .filter((o) => o.wallIndex === i && o.kind !== "utility")
      .map((o) => ({ o, span: openingSpan(o, L) }))
      .filter(({ span }) => span[1] > span[0])
      .sort((a, b) => a.span[0] - b.span[0]);

    let cursor = 0;
    for (const { o, span } of holes) {
      const [a, b] = span;
      if (a > cursor) pieces.push({ wallIndex: i, polygon: quad(cursor, a), bottom: 0, top: room.height });
      const lo = Math.min(o.elevation, room.height);
      const hi = Math.min(o.elevation + o.height, room.height);
      if (lo > 0) pieces.push({ wallIndex: i, polygon: quad(a, b), bottom: 0, top: lo });
      if (hi < room.height) pieces.push({ wallIndex: i, polygon: quad(a, b), bottom: hi, top: room.height });
      if (o.kind === "window" && hi > lo) {
        const mid = (a + b) / 2;
        panes.push({
          wallIndex: i,
          center: add(innerAt(mid), scale(outward, room.wallThickness / 2)),
          direction: wall.direction,
          width: b - a,
          bottom: lo,
          top: hi,
        });
      }
      cursor = Math.max(cursor, b);
    }
    if (cursor < L) pieces.push({ wallIndex: i, polygon: quad(cursor, L), bottom: 0, top: room.height });
  });

  return {
    pieces,
    panes,
    walls: walls.map((w, index) => ({
      index,
      middle: add(w.start, scale(w.direction, w.length / 2)),
      outward: scale(w.inwardNormal, -1),
    })),
  };
}

/** Utility points (water, power…) as markers on the inner wall surface. */
export function utilityMarkers(doc: Pick<ProjectDocument, "room">): { id: string; label: string; position: Point; height: number }[] {
  const walls = wallsOf(doc.room);
  return doc.room.openings
    .filter((o) => o.kind === "utility" && walls[o.wallIndex])
    .map((o) => {
      const w = walls[o.wallIndex]!;
      return {
        id: o.id,
        label: o.label ?? "",
        position: add(w.start, scale(w.direction, o.offset + o.width / 2)),
        height: o.elevation + o.height / 2,
      };
    });
}
