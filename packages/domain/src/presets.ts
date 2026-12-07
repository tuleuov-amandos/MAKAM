import type { ItemKind, PlacedItem } from "./project";

/**
 * Starting sizes for dimensioned boxes placed in the stage-1 editor. These
 * are common kitchen module sizes used only for planning on the plan; the user
 * edits them per item. They are NOT production rules: carcass, front and
 * hardware calculations come from the cabinet library and calculation engine.
 */
export interface ItemPreset {
  id: string;
  name: string;
  kind: ItemKind;
  width: number;
  depth: number;
  height: number;
  elevation: number;
}

export const ITEM_PRESETS: readonly ItemPreset[] = [
  { id: "base-600", name: "Нижний модуль", kind: "base", width: 600, depth: 560, height: 720, elevation: 100 },
  { id: "base-400", name: "Нижний модуль узкий", kind: "base", width: 400, depth: 560, height: 720, elevation: 100 },
  { id: "base-800", name: "Нижний модуль широкий", kind: "base", width: 800, depth: 560, height: 720, elevation: 100 },
  { id: "wall-600", name: "Верхний модуль", kind: "wall", width: 600, depth: 300, height: 720, elevation: 1400 },
  { id: "wall-400", name: "Верхний модуль узкий", kind: "wall", width: 400, depth: 300, height: 720, elevation: 1400 },
  { id: "tall-600", name: "Пенал", kind: "tall", width: 600, depth: 560, height: 2100, elevation: 100 },
  { id: "fridge-600", name: "Холодильник", kind: "appliance", width: 600, depth: 650, height: 2000, elevation: 0 },
];

let counter = 0;

/** Unique enough for ids inside one document; the server never trusts them. */
export function newId(prefix = "it"): string {
  counter = (counter + 1) % 1_000_000;
  const random = Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, "0");
  return `${prefix}_${Date.now().toString(36)}${random}${counter.toString(36)}`;
}

export function itemFromPreset(preset: ItemPreset, at: { x: number; y: number }, rotation = 0): PlacedItem {
  return {
    id: newId(),
    catalogId: null,
    name: preset.name,
    kind: preset.kind,
    x: at.x,
    y: at.y,
    rotation,
    width: preset.width,
    depth: preset.depth,
    height: preset.height,
    elevation: preset.elevation,
    config: null,
  };
}
