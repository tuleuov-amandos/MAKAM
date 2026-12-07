import type { Calculation, Catalogue, MaterialCutting, PartLine } from "@makam/calculation-engine";
import { describe, expect, it } from "vitest";
import { cutListText, materialsText, wastePercent } from "./order-lists";

const catalogue: Catalogue = {
  materials: [
    { id: "m", name: "ЛДСП 16", thickness: 16, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "h", name: "ХДФ 3", thickness: 3, sheetLength: null, sheetWidth: null, grain: false },
  ],
  edgeBands: [{ id: "e", name: "ПВХ 2", thicknessTenthMm: 20 }],
  hardware: [],
} as Catalogue;
const part = (over: Partial<PartLine>): PartLine =>
  ({
    key: "i:side",
    itemId: "i",
    cabinet: "1. Нижний шкаф",
    role: "side",
    name: "Боковина",
    materialId: "m",
    materialName: "ЛДСП 16",
    length: 720,
    width: 560,
    quantity: 2,
    edges: { length1: "e", length2: null, width1: "e", width2: null },
    calculated: { length: 720, width: 560, quantity: 2 },
    corrected: false,
    excluded: false,
    ...over,
  }) as PartLine;
const calculation: Calculation = {
  parts: [part({}), part({ key: "i:shelf", name: "Полка", excluded: true })],
  hardware: [],
  problems: [],
  summary: {
    materials: [
      { materialId: "m", name: "ЛДСП 16", thickness: 16, area: 0.806, parts: 2 },
      { materialId: "h", name: "ХДФ 3", thickness: 3, area: 1.25, parts: 1 },
    ],
    edges: [{ edgeBandId: "e", name: "ПВХ 2", length: 2.66 }],
    hardware: [{ hardwareId: "x", variant: null, name: "Петля", unit: "шт", quantity: 4 }],
  },
};
// One sheet 2800 × 2070 = 5.796 m², parts 0.806 m²: utilisation 0.139, waste 86 %.
const plan: MaterialCutting[] = [
  {
    materialId: "m",
    name: "ЛДСП 16",
    reason: null,
    sheet: { length: 2800, width: 2070 },
    result: { sheets: [{} as never], unplaced: [], sheetArea: 5_796_000, usedArea: 806_400, wasteArea: 4_989_600, utilisation: 806_400 / 5_796_000 },
  },
  { materialId: "h", name: "ХДФ 3", reason: "Нет размера листа", sheet: null, result: null },
];

describe("order lists", () => {
  it("waste share of the sheets", () => {
    expect(wastePercent(plan[0]!)).toBe(86);
    expect(wastePercent(plan[1]!)).toBeNull();
  });

  it("materials: sheets from the layout, area without one, edge and hardware", () => {
    expect(materialsText("Кухня", calculation, plan)).toBe(
      [
        "Список материалов — Кухня",
        "",
        "Листовые материалы:",
        "- ЛДСП 16: 1 л. 2800×2070 мм (отход 86%)",
        "- ХДФ 3: 1,25 м² деталей (нет карты раскроя)",
        "",
        "Кромка (с запасом на торцы):",
        "- ПВХ 2: 2,66 м",
        "",
        "Фурнитура:",
        "- Петля: 4 шт",
      ].join("\n"),
    );
  });

  it("cut list: tab-separated, cut size without the edge, excluded parts left out", () => {
    expect(cutListText(calculation, catalogue, true).split("\n")).toEqual([
      "Деталь\tДлина\tШирина\tКол-во\tМатериал\tШкаф",
      "Боковина\t718\t558\t2\tЛДСП 16\t1. Нижний шкаф",
    ]);
    expect(cutListText(calculation, catalogue, false).split("\n")[1]).toBe("Боковина\t720\t560\t2\tЛДСП 16\t1. Нижний шкаф");
  });
});

describe("estimateText", () => {
  it("sheets where the size is known, m² otherwise", async () => {
    const { estimateText } = await import("./order-lists");
    const text = estimateText("Кухня", [
      { materialId: "m", name: "ЛДСП 16", partsArea: 9.072, area: 10.886, sheets: 2, sheet: { length: 2800, width: 2070 } },
      { materialId: "f", name: "МДФ 18", partsArea: 0.432, area: 0.518, sheets: null, sheet: null },
    ], 20);
    expect(text).toBe("Список материалов — Кухня\n(по площади деталей + 20% на отход)\n\n- ЛДСП 16: 2 л. 2800×2070 мм (10,886 м²)\n- МДФ 18: 0,518 м²");
  });
});
