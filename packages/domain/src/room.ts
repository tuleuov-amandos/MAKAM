import {
  EPSILON_MM,
  distance,
  isSimplePolygon,
  dot,
  normalize,
  signedArea2,
  sub,
  type Point,
} from "./geometry";

/**
 * A room on the plan: a closed polygon of the walls' INNER faces (the usable
 * floor outline), in millimetres. Wall i goes from vertex i to vertex i+1.
 */
export interface Room {
  vertices: Point[];
  /** Wall thickness, drawn outside the inner outline. */
  wallThickness: number;
  /** Floor-to-ceiling height. */
  height: number;
  openings: Opening[];
}

export type OpeningKind = "window" | "door" | "utility";

/**
 * An opening or service point on a wall: window, door, or a utility point
 * (water, drain, gas, socket) that cabinets have to respect.
 */
export interface Opening {
  id: string;
  kind: OpeningKind;
  wallIndex: number;
  /** Distance from the wall's start vertex to the opening's start, along the wall. */
  offset: number;
  width: number;
  /** Bottom of the opening above the floor (0 for doors). */
  elevation: number;
  height: number;
  label?: string;
}

export interface Wall {
  index: number;
  start: Point;
  end: Point;
  length: number;
  /** Unit vector from start to end. */
  direction: Point;
  /** Unit normal pointing into the room. */
  inwardNormal: Point;
}

export const DEFAULT_WALL_THICKNESS = 100;
export const DEFAULT_ROOM_HEIGHT = 2700;

function assertPositiveInt(name: string, v: number): void {
  if (!Number.isInteger(v) || v <= 0)
    throw new RangeError(`${name} must be a positive integer (mm), got ${v}`);
}

/** Rectangular room, inner size width × depth. */
export function rectangleRoom(width: number, depth: number): Point[] {
  assertPositiveInt("width", width);
  assertPositiveInt("depth", depth);
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
}

/**
 * L-shaped room: a width × depth rectangle with a cutWidth × cutDepth
 * rectangle removed from its bottom-right corner.
 */
export function lShapedRoom(
  width: number,
  depth: number,
  cutWidth: number,
  cutDepth: number,
): Point[] {
  assertPositiveInt("width", width);
  assertPositiveInt("depth", depth);
  assertPositiveInt("cutWidth", cutWidth);
  assertPositiveInt("cutDepth", cutDepth);
  if (cutWidth >= width || cutDepth >= depth) {
    throw new RangeError(
      "L-shape cut must be smaller than the room in both directions",
    );
  }
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth - cutDepth },
    { x: width - cutWidth, y: depth - cutDepth },
    { x: width - cutWidth, y: depth },
    { x: 0, y: depth },
  ];
}

/**
 * U-shaped (П-shaped) room: a width × depth rectangle with a notch cut into
 * its bottom side, starting notchOffset from the left, notchWidth wide and
 * notchDepth deep.
 */
export function uShapedRoom(
  width: number,
  depth: number,
  notchOffset: number,
  notchWidth: number,
  notchDepth: number,
): Point[] {
  assertPositiveInt("width", width);
  assertPositiveInt("depth", depth);
  assertPositiveInt("notchOffset", notchOffset);
  assertPositiveInt("notchWidth", notchWidth);
  assertPositiveInt("notchDepth", notchDepth);
  if (notchOffset + notchWidth >= width)
    throw new RangeError("U-shape notch must leave a wall on both sides");
  if (notchDepth >= depth)
    throw new RangeError("U-shape notch must be shallower than the room");
  const x1 = notchOffset;
  const x2 = notchOffset + notchWidth;
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: x2, y: depth },
    { x: x2, y: depth - notchDepth },
    { x: x1, y: depth - notchDepth },
    { x: x1, y: depth },
    { x: 0, y: depth },
  ];
}

export function createRoom(
  vertices: Point[],
  options: Partial<Omit<Room, "vertices">> = {},
): Room {
  const room: Room = {
    vertices,
    wallThickness: options.wallThickness ?? DEFAULT_WALL_THICKNESS,
    height: options.height ?? DEFAULT_ROOM_HEIGHT,
    openings: options.openings ?? [],
  };
  const problems = validateRoom(room);
  if (problems.length > 0) throw new RangeError(problems.join("; "));
  return room;
}

/** Derives the walls of a room. The inward normal works for any simple polygon. */
export function wallsOf(room: Pick<Room, "vertices">): Wall[] {
  const v = room.vertices;
  // Interior lies to the left of each edge when the signed area is positive.
  const interiorOnLeft = signedArea2(v) > 0;
  return v.map((start, index) => {
    const end = v[(index + 1) % v.length]!;
    const direction = normalize(sub(end, start));
    // "Left" in the maths sense (rotate +90°), independent of how y is drawn.
    const left = { x: -direction.y, y: direction.x };
    const right = { x: direction.y, y: -direction.x };
    const inwardNormal = interiorOnLeft ? left : right;
    return {
      index,
      start,
      end,
      length: distance(start, end),
      direction,
      inwardNormal,
    };
  });
}

/**
 * Outer outline of the walls: each inner vertex pushed outwards by the wall
 * thickness with a mitred corner, so wall i is the quad
 * [inner[i], inner[i+1], outer[i+1], outer[i]].
 */
export function outerOutline(
  room: Pick<Room, "vertices" | "wallThickness">,
): Point[] {
  const walls = wallsOf(room);
  const n = walls.length;
  return room.vertices.map((v, i) => {
    const n1 = walls[(i - 1 + n) % n]!.inwardNormal;
    const n2 = walls[i]!.inwardNormal;
    // Outward normals are the negated inward ones; mitre = t·(o1+o2)/(1+o1·o2).
    const k = room.wallThickness / (1 + dot(n1, n2));
    return { x: v.x - (n1.x + n2.x) * k, y: v.y - (n1.y + n2.y) * k };
  });
}

/** Human-readable problems with a room; empty when the room is valid. */
export function validateRoom(room: Room): string[] {
  const problems: string[] = [];
  if (!isSimplePolygon(room.vertices))
    problems.push(
      "Контур помещения должен быть замкнутым и без самопересечений",
    );
  if (!Number.isInteger(room.wallThickness) || room.wallThickness <= 0)
    problems.push("Толщина стены должна быть больше 0 мм");
  if (!Number.isInteger(room.height) || room.height <= 0)
    problems.push("Высота помещения должна быть больше 0 мм");
  if (problems.length > 0) return problems;
  const walls = wallsOf(room);
  for (const o of room.openings) {
    const wall = walls[o.wallIndex];
    if (!wall) {
      problems.push(`Проём ${o.id}: стена ${o.wallIndex + 1} не существует`);
      continue;
    }
    if (o.width <= 0 || o.height <= 0)
      problems.push(`Проём ${o.id}: размеры должны быть больше 0`);
    if (o.offset < 0 || o.offset + o.width > wall.length + EPSILON_MM) {
      problems.push(
        `Проём ${o.id} выходит за пределы стены ${o.wallIndex + 1}`,
      );
    }
    if (o.elevation < 0 || o.elevation + o.height > room.height + EPSILON_MM) {
      problems.push(`Проём ${o.id} выходит за пределы высоты помещения`);
    }
  }
  return problems;
}

/**
 * Moves the vertex at `index` keeping the room valid. Openings on walls whose
 * length shrinks below what they need are clamped. Returns null if the move
 * would make the outline invalid (self-intersection or zero-length wall).
 */
export function moveRoomVertex(
  room: Room,
  index: number,
  to: Point,
): Room | null {
  if (index < 0 || index >= room.vertices.length) return null;
  const vertices = room.vertices.map((p, i) =>
    i === index ? { x: Math.round(to.x), y: Math.round(to.y) } : p,
  );
  if (!isSimplePolygon(vertices)) return null;
  const next = { ...room, vertices };
  const walls = wallsOf(next);
  const openings = room.openings.map((o) => {
    const wall = walls[o.wallIndex]!;
    const width = Math.min(o.width, Math.floor(wall.length));
    const offset = Math.min(
      Math.max(0, o.offset),
      Math.floor(wall.length - width),
    );
    return { ...o, width, offset };
  });
  return { ...next, openings };
}

/**
 * Sets the length of wall `index` by moving the wall's end vertex along the
 * wall direction; the next vertex moves by the same amount so the following
 * wall keeps its direction (in an orthogonal room the opposite wall changes
 * length accordingly, as on a real plan). Returns null if the result is invalid.
 */
export function setWallLength(
  room: Room,
  index: number,
  newLength: number,
): Room | null {
  if (!Number.isInteger(newLength) || newLength <= 0) return null;
  const walls = wallsOf(room);
  const wall = walls[index];
  if (!wall) return null;
  const delta = newLength - wall.length;
  const n = room.vertices.length;
  const shift = { x: wall.direction.x * delta, y: wall.direction.y * delta };
  const moved = new Set([(index + 1) % n, (index + 2) % n]);
  const vertices = room.vertices.map((p, i) =>
    moved.has(i)
      ? { x: Math.round(p.x + shift.x), y: Math.round(p.y + shift.y) }
      : p,
  );
  if (!isSimplePolygon(vertices)) return null;
  const next = { ...room, vertices };
  return validateRoom(next).length === 0 ? next : null;
}
