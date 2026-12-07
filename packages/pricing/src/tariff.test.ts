import { describe, expect, it } from "vitest";
import { priceListSchema } from "./pricing";
import { tariffFromLegacyPrices, tariffPrice, type TariffInput } from "./tariff";

// The kitchen part of the earlier MAKAM calculator's price file (stored as cost = Makam price × 0.4).
const legacy = {
  margin: 0.6,
  roundTo: 1000,
  kitchen: {
    materials: {
      film: { name: "МДФ в плёнке", perM: 88000, tallPerM2: 36000, sidePanel: 26000, islandPerM: 76000 },
      painted: { name: "МДФ в краске", perM: 116000, tallPerM2: 52000, sidePanel: 34000, islandPerM: 104000 },
    },
    milling: { thin: { name: "Тонкая выборка (МДФ 18 мм)", perM: 10000 }, complex: { name: "Сложная 3D-фрезеровка", perM: 20000 } },
    backlight: { firstM: 12000, nextM: 6000, powerBlock: 12000 },
    extras: [
      { id: "drawer_blum", name: "Ящик Tandem Blum", unit: "шт.", price: 30000, cost: 12000 },
      { id: "aventos", name: "Aventos HF (складной механизм)", unit: "шт.", price: 150000, cost: 60000 },
      { id: "stone1", name: "Столешница Grandex, вариант 1", unit: "пог. м", price: 140000, cost: 56000 },
      { id: "mirror", name: "Зеркало обычное", unit: "м²", price: 35000, cost: 14000 },
    ],
  },
};
const tariff = tariffFromLegacyPrices(legacy)!;
const input = (over: Partial<TariffInput> = {}): TariffInput => ({
  materialId: "painted",
  millingId: null,
  length: 3000,
  tall: [],
  visibleSides: 1,
  backlight: 0,
  powerBlocks: 0,
  extras: {},
  ...over,
});
const total = (over: Partial<TariffInput>) => {
  const r = tariffPrice(tariff, input(over));
  if (!r.ok) throw new Error(r.reason);
  return r.sum;
};

describe("Makam tariff", () => {
  it("old price file: cost / (1 − margin) gives Makam's client prices", () => {
    expect(tariff.materials).toEqual([
      { id: "film", name: "МДФ в плёнке", perMeter: 220000, tallPerSquareMeter: 90000, sidePanel: 65000 },
      { id: "painted", name: "МДФ в краске", perMeter: 290000, tallPerSquareMeter: 130000, sidePanel: 85000 },
    ]);
    expect(tariff.milling.map((m) => m.perMeter)).toEqual([25000, 50000]);
    expect(tariff.backlight).toEqual({ firstMeter: 30000, nextMeter: 15000, powerBlock: 30000 });
    expect(tariff.extras[2]).toEqual({ id: "stone1", name: "Столешница Grandex, вариант 1", unit: "пог. м", price: 140000 });
    expect(tariff.extras[3]!.unit).toBe("м²");
    expect(tariff.roundTo).toBe(1000);
    expect(tariffFromLegacyPrices({ margin: 0.6 })).toBeNull();
  });

  it("running metres × material tariff (control examples of the old calculator)", () => {
    expect(total({})).toBe(870000);
    expect(total({ materialId: "film" })).toBe(660000);
  });

  it("tall cabinets by front area, paid sides, milling", () => {
    expect(total({ tall: [{ width: 600, height: 2400 }] }) - total({})).toBe(187200);
    expect(total({ visibleSides: 2 }) - total({})).toBe(85000);
    expect(total({ visibleSides: 0 })).toBe(total({}));
    expect(total({ length: 4000, millingId: "thin" }) - total({ length: 4000 })).toBe(100000);
  });

  it("backlight and power blocks", () => {
    expect(total({ backlight: 1000 }) - total({})).toBe(30000);
    expect(total({ backlight: 3000, powerBlocks: 2 }) - total({})).toBe(30000 + 2 * 15000 + 60000);
  });

  it("extras at their price; total rounded to the tariff's step", () => {
    expect(total({ extras: { drawer_blum: 2, stone1: 3.5, aventos: 1, unknown: 4 } }) - total({})).toBe(700000);
    const r = tariffPrice(tariff, input({ length: 2345 }));
    expect(r.ok && r.sum).toBe(680050);
    expect(r.ok && r.total).toBe(680000);
  });

  it("no material chosen: no price", () => {
    expect(tariffPrice(tariff, input({ materialId: null }))).toEqual({ ok: false, reason: "Выберите материал" });
  });

  it("price list keeps the tariff; older lists have none", () => {
    expect(priceListSchema.parse({ materials: {}, edgeBands: {}, hardware: {} }).kitchenTariff).toBeNull();
    expect(priceListSchema.parse({ materials: {}, edgeBands: {}, hardware: {}, kitchenTariff: tariff }).kitchenTariff).toEqual(tariff);
  });
});
