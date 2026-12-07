/**
 * Finishes for showing cabinets in 3D and choosing a colour with the customer.
 * Appearance only: no material, thickness or price is implied — materials
 * with prices are a database catalogue from Этап 3.
 */
export interface Finish {
  id: string;
  name: string;
  /** sRGB colour, "#rrggbb". */
  color: string;
  /** Wood-like finishes get a subtle grain in 3D. */
  wood: boolean;
}

export const FINISHES: readonly Finish[] = [
  { id: "white", name: "Белый", color: "#f2f0eb", wood: false },
  { id: "light-grey", name: "Светло-серый", color: "#cfd0cc", wood: false },
  { id: "graphite", name: "Графит", color: "#45474a", wood: false },
  { id: "black", name: "Чёрный", color: "#202022", wood: false },
  { id: "beige", name: "Бежевый", color: "#d8c6a8", wood: false },
  { id: "sage", name: "Шалфей", color: "#9ca68e", wood: false },
  { id: "navy", name: "Тёмно-синий", color: "#2f3d55", wood: false },
  { id: "oak", name: "Дуб натуральный", color: "#c39a6b", wood: true },
  { id: "walnut", name: "Орех", color: "#6e4b34", wood: true },
];

/** Shown for an id that is not in the catalogue (e.g. removed later), so nothing breaks. */
export const UNKNOWN_FINISH: Finish = { id: "unknown", name: "Неизвестная отделка", color: "#b0b0b0", wood: false };

export function finishById(id: string): Finish {
  return FINISHES.find((f) => f.id === id) ?? UNKNOWN_FINISH;
}
