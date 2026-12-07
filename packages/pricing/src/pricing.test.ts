import { describe, expect, it } from "vitest";
import { calculatePrice, emptyPriceList, type PriceList, type Quantities } from "./pricing";

// Test input (not real prices).
const q: Quantities = {
  materials: [
    { id: "ldsp", name: "ЛДСП 16", area: 6.5, sheets: 2 },
    { id: "hdf", name: "ХДФ 3", area: 1.2, sheets: null },
  ],
  edgeBands: [{ id: "pvc", name: "ПВХ 2", length: 12.5 }],
  hardware: [
    { id: "hinge", variant: null, name: "Петля", unit: "шт", quantity: 8 },
    { id: "slide", variant: "500 мм", name: "Направляющие 500 мм", unit: "компл", quantity: 3 },
  ],
  sheetsCut: 2,
  cabinets: 4,
};
const list: PriceList = {
  markupPercent: 30,
  materials: { ldsp: { perSheet: 25_000, perSquareMeter: 4_500 }, hdf: { perSheet: 6_000, perSquareMeter: 1_100 } },
  edgeBands: { pvc: 150 },
  hardware: { hinge: 900, slide: 5_000, "slide:500 мм": 6_500 },
  services: { cuttingPerSheet: 3_000, edgingPerMeter: 200, assemblyPerCabinet: 5_000 },
};

describe("calculatePrice", () => {
  it("control example", () => {
    const r = calculatePrice(q, list);
    expect(r.lines.map((l) => [l.name, l.quantity, l.unit, l.amount])).toEqual([
      ["ЛДСП 16", 2, "лист", 50_000], // 2 sheets × 25 000
      ["ХДФ 3", 1.2, "м²", 1_320], // no layout → 1.2 m² × 1 100
      ["ПВХ 2", 12.5, "м", 1_875], // 12.5 × 150
      ["Петля", 8, "шт", 7_200],
      ["Направляющие 500 мм", 3, "компл", 19_500], // the variant price, not the item price
      ["Распил", 2, "лист", 6_000],
      ["Кромкование", 12.5, "м", 2_500],
      ["Сборка", 4, "шкаф", 20_000],
    ]);
    expect(r.cost).toBe(108_395);
    expect(r.markup).toBe(32_519); // round(108 395 × 0.3 = 32 518.5)
    expect(r.price).toBe(140_914);
    expect(r.missing).toEqual([]);
  });

  it("positions without a price are listed, not counted as zero", () => {
    const r = calculatePrice(q, { ...emptyPriceList(), edgeBands: { pvc: 150 } });
    expect(r.missing).toEqual(["ЛДСП 16", "ХДФ 3", "Петля", "Направляющие 500 мм"]);
    expect(r.cost).toBe(1_875);
    // Optional services without a price are simply not charged.
    expect(r.lines.some((l) => l.group === "service")).toBe(false);
  });
});
