import { describe, expect, it } from "vitest";
import { calculatePrice, emptyEstimate, emptyPriceList, priceListSchema, type PriceList, type Quantities } from "./pricing";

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
};
const list: PriceList = {
  coefficient: 3,
  materials: { ldsp: { perSheet: 25_000, perSquareMeter: 4_500 }, hdf: { perSheet: 6_000, perSquareMeter: 1_100 } },
  edgeBands: { pvc: 150 },
  hardware: { hinge: 900, slide: 5_000, "slide:500 мм": 6_500 },
  estimate: emptyEstimate(),
  kitchenTariff: null,
};

describe("calculatePrice", () => {
  it("control example: materials × 3", () => {
    const r = calculatePrice(q, list);
    expect(r.lines.map((l) => [l.name, l.quantity, l.unit, l.amount])).toEqual([
      ["ЛДСП 16", 2, "лист", 50_000], // 2 sheets × 25 000
      ["ХДФ 3", 1.2, "м²", 1_320], // no layout → 1.2 m² × 1 100
      ["ПВХ 2", 12.5, "м", 1_875], // 12.5 × 150
      ["Петля", 8, "шт", 7_200],
      ["Направляющие 500 мм", 3, "компл", 19_500], // the variant price, not the item price
    ]);
    expect(r.materials).toBe(79_895);
    expect(r.price).toBe(239_685); // 79 895 × 3
    expect(r.work).toBe(159_790); // work, services, delivery = 239 685 − 79 895
    expect(r.missing).toEqual([]);
  });

  it("a fractional coefficient is rounded to whole tenge", () => {
    // 79 895 × 2.35 = 187 753.25 → 187 753
    expect(calculatePrice(q, { ...list, coefficient: 2.35 }).price).toBe(187_753);
  });

  it("no coefficient: materials only, no price", () => {
    const r = calculatePrice(q, { ...list, coefficient: null });
    expect(r).toMatchObject({ materials: 79_895, price: null, work: null });
  });

  it("positions without a price are listed, not counted as zero", () => {
    const r = calculatePrice(q, { ...emptyPriceList(), edgeBands: { pvc: 150 } });
    expect(r.missing).toEqual(["ЛДСП 16", "ХДФ 3", "Петля", "Направляющие 500 мм"]);
    expect(r.materials).toBe(1_875);
  });

  it("price lists saved before the coefficient keep their prices", () => {
    const old = { markupPercent: 30, materials: { ldsp: { perSheet: 25_000, perSquareMeter: null } }, edgeBands: {}, hardware: {}, services: {} };
    expect(priceListSchema.parse(old)).toEqual({ estimate: emptyEstimate(), kitchenTariff: null, coefficient: null, materials: { ldsp: { perSheet: 25_000, perSquareMeter: null } }, edgeBands: {}, hardware: {} });
    expect(priceListSchema.safeParse({ ...list, coefficient: 0.5 }).success).toBe(false);
    expect(priceListSchema.safeParse({ ...list, coefficient: 2.555 }).success).toBe(false);
  });
});
