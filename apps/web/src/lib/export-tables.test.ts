import type { Calculation, Catalogue, PartLine } from "@makam/calculation-engine";
import { describe, expect, it } from "vitest";
import { calculationTables, fileName } from "./export-tables";

const catalogue: Catalogue = {
  materials: [{ id: "m", name: "ЛДСП 16", thickness: 16, sheetLength: 2800, sheetWidth: 2070, grain: false }],
  edgeBands: [{ id: "e", name: "ПВХ 2", thicknessTenthMm: 20 }],
  hardware: [],
};
const part = (over: Partial<PartLine>): PartLine => ({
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
} as PartLine);
const calculation: Calculation = {
  parts: [part({}), part({ key: "i:shelf", name: "Полка", excluded: true }), part({ key: "extra:x", name: "Планка", calculated: null })],
  hardware: [],
  problems: [],
  summary: { materials: [{ materialId: "m", name: "ЛДСП 16", thickness: 16, area: 1.209, parts: 3 }], edges: [], hardware: [] },
};

describe("calculationTables", () => {
  it("parts list: excluded parts left out, edges by name, cut size with the edge subtracted", () => {
    const [parts] = calculationTables(calculation, catalogue, [], true, null);
    expect(parts!.name).toBe("Детали");
    expect(parts!.rows).toHaveLength(3);
    // 720 − 2 (band on Ш1) = 718; 560 − 2 (band on Д1) = 558.
    expect(parts!.rows[1]).toEqual([1, "1. Нижний шкаф", "Боковина", "ЛДСП 16", 720, 560, 2, "ПВХ 2", "", "ПВХ 2", "", 718, 558, ""]);
    expect(parts!.rows[2]!.at(-1)).toBe("добавлена вручную");
  });

  it("no cut columns without cutting settings; no cutting and cost sheets without data", () => {
    const tables = calculationTables(calculation, catalogue, [], null, null);
    expect(tables[0]!.rows[0]).not.toContain("Раскрой длина, мм");
    expect(tables.map((t) => t.name)).toEqual(["Детали", "Материалы", "Кромка", "Фурнитура"]);
  });

  it("cost sheet marks positions without a price", () => {
    const price = {
      lines: [{ group: "material" as const, name: "ЛДСП 16", quantity: 1, unit: "лист", unitPrice: null, amount: null }],
      materials: 0,
      coefficient: null,
      work: null,
      price: null,
      missing: ["ЛДСП 16"],
    };
    const cost = calculationTables(calculation, catalogue, [], null, price).at(-1)!;
    expect(cost.name).toBe("Себестоимость");
    expect(cost.rows[1]).toEqual(["Материалы", "ЛДСП 16", 1, "лист", null, "нет цены"]);
    expect(cost.rows.at(-1)![1]).toMatch(/итог неполный/);
  });
});

describe("fileName", () => {
  it("drops characters file systems reject", () => {
    expect(fileName('Кухня: "Иванов" 1/2', "xlsx")).toBe("Кухня Иванов 1 2.xlsx");
    expect(fileName("///", "json")).toBe("проект.json");
  });
});
