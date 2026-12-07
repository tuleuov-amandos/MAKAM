import { newId, type BlindCorner, type CabinetConfig, type FrontLayout, type ItemKind, type PlacedItem } from "@makam/domain";

/**
 * Cabinet types the editor offers (Этап 2). A type fixes what a cabinet is
 * (layer, allowed fronts) and gives starting sizes for planning; the user
 * edits sizes and parameters per cabinet.
 *
 * The starting sizes are the same planning sizes stage 1 used for its boxes
 * (габаритные блоки). They are NOT production rules: carcass parts,
 * front sizes, hinges and runners come from the calculation engine (Этап 3).
 */
export type CabinetCategory = "base" | "wall" | "tall" | "appliance";

export interface CabinetType {
  id: string;
  name: string;
  category: CabinetCategory;
  kind: ItemKind;
  description: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  /** Front layouts this type allows; the first one is the default. Empty for appliances. */
  fronts: readonly FrontLayout[];
  drawerCount: number;
  shelves: number;
  /** Corner cabinets: the starting blind part (hidden behind the neighbouring run). */
  blind?: BlindCorner;
}

export const CATEGORY_NAMES: Record<CabinetCategory, string> = {
  base: "Нижние шкафы",
  wall: "Верхние шкафы",
  tall: "Пеналы",
  appliance: "Техника",
};

export const CABINET_TYPES: readonly CabinetType[] = [
  {
    id: "base-door",
    name: "Нижний шкаф",
    category: "base",
    kind: "base",
    description: "Распашные двери, полки",
    width: 600,
    depth: 560,
    height: 720,
    elevation: 100,
    fronts: ["door-left", "door-right", "double-door", "open"],
    drawerCount: 1,
    shelves: 1,
  },
  {
    id: "base-drawers",
    name: "Нижний шкаф с ящиками",
    category: "base",
    kind: "base",
    description: "Выдвижные ящики",
    width: 600,
    depth: 560,
    height: 720,
    elevation: 100,
    fronts: ["drawers"],
    drawerCount: 3,
    shelves: 0,
  },
  {
    id: "base-sink",
    name: "Шкаф под мойку",
    category: "base",
    kind: "base",
    description: "Без полок, место под сифон",
    width: 800,
    depth: 560,
    height: 720,
    elevation: 100,
    fronts: ["double-door", "door-left", "door-right"],
    drawerCount: 1,
    shelves: 0,
  },
  {
    id: "base-corner",
    name: "Нижний угловой шкаф",
    category: "base",
    kind: "base",
    description: "Глухой угол: часть шкафа уходит под соседний ряд",
    width: 1000,
    depth: 560,
    height: 720,
    elevation: 100,
    fronts: ["door-left", "door-right", "open"],
    drawerCount: 1,
    shelves: 1,
    // Neighbouring base run (560 deep) plus 40 mm so the door clears its fronts.
    blind: { side: "left", width: 600 },
  },
  {
    id: "wall-door",
    name: "Верхний шкаф",
    category: "wall",
    kind: "wall",
    description: "Распашные или подъёмные фасады",
    width: 600,
    depth: 300,
    height: 720,
    elevation: 1400,
    fronts: ["door-left", "door-right", "double-door", "lift-up", "open"],
    drawerCount: 1,
    shelves: 2,
  },
  {
    id: "wall-corner",
    name: "Верхний угловой шкаф",
    category: "wall",
    kind: "wall",
    description: "Глухой угол: часть шкафа уходит за соседний ряд",
    width: 900,
    depth: 300,
    height: 720,
    elevation: 1400,
    fronts: ["door-left", "door-right", "open"],
    drawerCount: 1,
    shelves: 2,
    // Neighbouring wall run (300 deep) plus 50 mm so the door clears its fronts.
    blind: { side: "left", width: 350 },
  },
  {
    id: "tall-pantry",
    name: "Пенал",
    category: "tall",
    kind: "tall",
    description: "Высокий шкаф с полками",
    width: 600,
    depth: 560,
    height: 2100,
    elevation: 100,
    fronts: ["door-left", "door-right", "double-door", "open"],
    drawerCount: 1,
    shelves: 4,
  },
  {
    id: "fridge",
    name: "Холодильник",
    category: "appliance",
    kind: "appliance",
    description: "Отдельностоящий",
    width: 600,
    depth: 650,
    height: 2000,
    elevation: 0,
    fronts: [],
    drawerCount: 1,
    shelves: 0,
  },
];

export function cabinetType(id: string | null): CabinetType | undefined {
  return id === null ? undefined : CABINET_TYPES.find((t) => t.id === id);
}

/** Default parameters of a type; null for appliances (they have no fronts to configure). */
export function defaultConfig(type: CabinetType): CabinetConfig | null {
  const front = type.fronts[0];
  if (!front) return null;
  return {
    front,
    drawerCount: type.drawerCount,
    shelves: type.shelves,
    frontFinish: null,
    carcassFinish: null,
    blind: type.blind ? { ...type.blind } : null,
  };
}

/** A new cabinet of the given type, centred at `at`. */
export function cabinetFromType(type: CabinetType, at: { x: number; y: number }, rotation = 0): PlacedItem {
  return {
    id: newId(),
    catalogId: type.id,
    name: type.name,
    kind: type.kind,
    x: at.x,
    y: at.y,
    rotation,
    width: type.width,
    depth: type.depth,
    height: type.height,
    elevation: type.elevation,
    config: defaultConfig(type),
  };
}

/** Front layouts the editor may offer for an item: those of its type, or none for plain boxes. */
export function allowedFronts(item: Pick<PlacedItem, "catalogId" | "config">): readonly FrontLayout[] {
  if (!item.config) return [];
  return cabinetType(item.catalogId)?.fronts ?? [item.config.front];
}

export const FRONT_NAMES: Record<FrontLayout, string> = {
  "door-left": "Дверь, петли слева",
  "door-right": "Дверь, петли справа",
  "double-door": "Две двери",
  drawers: "Ящики",
  "lift-up": "Подъёмный фасад",
  open: "Открытый (без фасада)",
};
