import { applyKitchenLayout, KITCHEN_LAYOUTS, type KitchenLayout } from "@makam/cabinet-library";
import {
  createEmptyProject,
  createRoom,
  lShapedRoom,
  rectangleRoom,
  uShapedRoom,
  type Point,
  type ProjectDocument,
} from "@makam/domain";
import { z } from "zod";

/**
 * A new project is described by two independent choices:
 * 1. the room — its shape and inner sizes (the walls);
 * 2. the kitchen furniture — how a starting set of cabinets is placed.
 * Shared by the "new project" form (live preview) and the API.
 */

const mmSize = z.number().int().min(500, "Не меньше 500 мм").max(30_000, "Не больше 30 000 мм");

export const roomTemplateSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rectangle"), width: mmSize, depth: mmSize }),
  z.object({ type: z.literal("l"), width: mmSize, depth: mmSize, cutWidth: mmSize, cutDepth: mmSize }),
  z.object({
    type: z.literal("u"),
    width: mmSize,
    depth: mmSize,
    notchOffset: mmSize,
    notchWidth: mmSize,
    notchDepth: mmSize,
  }),
]);
export type RoomTemplate = z.infer<typeof roomTemplateSchema>;
export type RoomShape = RoomTemplate["type"];

export const kitchenLayoutSchema = z.enum(KITCHEN_LAYOUTS);

export interface RoomShapeInfo {
  id: RoomShape;
  name: string;
  description: string;
  fields: { key: string; label: string; value: number }[];
}

export const ROOM_SHAPES: readonly RoomShapeInfo[] = [
  {
    id: "rectangle",
    name: "Прямоугольная",
    description: "Обычная комната с четырьмя стенами",
    fields: [
      { key: "width", label: "Ширина комнаты", value: 3000 },
      { key: "depth", label: "Глубина комнаты", value: 2500 },
    ],
  },
  {
    id: "l",
    name: "С вырезанным углом",
    description: "Одного угла комнаты нет — он занят другим помещением (справа внизу на плане)",
    fields: [
      { key: "width", label: "Ширина комнаты", value: 4000 },
      { key: "depth", label: "Глубина комнаты", value: 3000 },
      { key: "cutWidth", label: "Вырезанный угол: ширина", value: 1500 },
      { key: "cutDepth", label: "Вырезанный угол: глубина", value: 1000 },
    ],
  },
  {
    id: "u",
    name: "С выступом",
    description: "В нижней стене выступ внутрь комнаты (колонна, короб, ниша соседнего помещения)",
    fields: [
      { key: "width", label: "Ширина комнаты", value: 4000 },
      { key: "depth", label: "Глубина комнаты", value: 3000 },
      { key: "notchOffset", label: "Выступ: отступ от левой стены", value: 1200 },
      { key: "notchWidth", label: "Выступ: ширина", value: 1600 },
      { key: "notchDepth", label: "Выступ: глубина", value: 800 },
    ],
  },
];

/** Inner outline of the room; throws RangeError with a message for the user. */
export function roomVertices(t: RoomTemplate): Point[] {
  if (t.type === "rectangle") return rectangleRoom(t.width, t.depth);
  if (t.type === "l") {
    if (t.cutWidth >= t.width || t.cutDepth >= t.depth) {
      throw new RangeError("Вырезанный угол должен быть меньше комнаты по ширине и по глубине");
    }
    return lShapedRoom(t.width, t.depth, t.cutWidth, t.cutDepth);
  }
  if (t.notchOffset + t.notchWidth >= t.width) {
    throw new RangeError("Выступ должен оставлять стену справа: отступ + ширина выступа меньше ширины комнаты");
  }
  if (t.notchDepth >= t.depth) throw new RangeError("Выступ должен быть меньше глубины комнаты");
  return uShapedRoom(t.width, t.depth, t.notchOffset, t.notchWidth, t.notchDepth);
}

/**
 * The starting document: the room, then the chosen furniture layout.
 * `gaps` lists parts of walls the starting cabinets did not cover.
 */
export function newProjectDocument(template: RoomTemplate, layout: KitchenLayout) {
  const doc: ProjectDocument = { ...createEmptyProject(), room: createRoom(roomVertices(template)) };
  return applyKitchenLayout(doc, layout);
}
