import { z } from "zod";
import { kitchenTariffSchema } from "./tariff";

/**
 * Price of a project in KZT (whole tenge) from a price list. Prices and the
 * coefficient are entered by the user (stored in the database); there are
 * none in the code.
 *
 * Only the materials are counted in detail (расход материалов):
 *   material: sheets × price per sheet (when the cutting layout is known and a
 *             sheet price is set), otherwise area (m²) × price per m²;
 *   edge band: length (m) × price per metre;
 *   hardware: quantity × price per unit (a price for a variant, e.g. a runner
 *             length, takes precedence over the price of the item).
 * Work, services and delivery are one coefficient on the materials:
 *   price = round(materials × coefficient),
 *   work, services and delivery = price − materials.
 * Every line is rounded to whole tenge. A position without a price is listed
 * as missing (the total is then incomplete), never counted as zero.
 */

const tenge = z.number().int().min(0).max(1_000_000_000);

export const priceListSchema = z.object({
  /** Price ÷ materials, e.g. 3; null until the user sets it. Up to two decimals. */
  coefficient: z
    .number()
    .min(1, "Коэффициент — не меньше 1")
    .max(100)
    .refine((v) => Math.round(v * 100) === v * 100, "Коэффициент — не больше двух знаков после запятой")
    .nullable()
    .default(null),
  materials: z.record(z.string(), z.object({ perSheet: tenge.nullable(), perSquareMeter: tenge.nullable() })),
  edgeBands: z.record(z.string(), tenge),
  /** Key: hardware id, or `<hardware id>:<variant>` for a variant. */
  hardware: z.record(z.string(), tenge),
  /** Materials of the quick estimate by area (see calculation-engine estimate.ts); null until chosen. */
  estimate: z
    .object({
      carcass: z.string().nullable(),
      front: z.string().nullable(),
      back: z.string().nullable(),
      worktop: z.string().nullable(),
      plinth: z.string().nullable(),
      wastePercent: z.number().int("Процент отхода — целое число").min(0).max(100).nullable(),
    })
    .default({ carcass: null, front: null, back: null, worktop: null, plinth: null, wastePercent: null }),
  /** Makam's client tariffs for a quick kitchen price (see tariff.ts); null until entered. */
  kitchenTariff: kitchenTariffSchema.nullable().default(null),
});
export type PriceList = z.infer<typeof priceListSchema>;

export function emptyPriceList(): PriceList {
  return { coefficient: null, materials: {}, edgeBands: {}, hardware: {}, estimate: emptyEstimate(), kitchenTariff: null };
}

export function emptyEstimate(): PriceList["estimate"] {
  return { carcass: null, front: null, back: null, worktop: null, plinth: null, wastePercent: null };
}

export interface Quantities {
  /** Sheets from the cutting layout, or null if there is none for the material. */
  materials: { id: string; name: string; area: number; sheets: number | null }[];
  /** Metres. */
  edgeBands: { id: string; name: string; length: number }[];
  hardware: { id: string; variant: string | null; name: string; unit: string; quantity: number }[];
}

export type PriceGroup = "material" | "edge" | "hardware";

export interface PriceLine {
  group: PriceGroup;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number | null;
  amount: number | null;
}

export interface PriceResult {
  lines: PriceLine[];
  /** Materials: sum of the lines with a price. */
  materials: number;
  coefficient: number | null;
  /** Work, services and delivery (price − materials); null without a coefficient. */
  work: number | null;
  /** Price for the customer; null without a coefficient. */
  price: number | null;
  /** Names of positions without a price; the total is incomplete while this is not empty. */
  missing: string[];
}

export function calculatePrice(q: Quantities, list: PriceList): PriceResult {
  const lines: PriceLine[] = [];
  const missing: string[] = [];
  const line = (group: PriceGroup, name: string, quantity: number, unit: string, unitPrice: number | null) => {
    const amount = unitPrice === null ? null : Math.round(quantity * unitPrice);
    if (unitPrice === null) missing.push(name);
    lines.push({ group, name, quantity, unit, unitPrice, amount });
  };

  for (const m of q.materials) {
    const p = list.materials[m.id];
    if (p?.perSheet != null && m.sheets !== null) line("material", m.name, m.sheets, "лист", p.perSheet);
    else if (p?.perSquareMeter != null) line("material", m.name, m.area, "м²", p.perSquareMeter);
    else line("material", m.name, m.sheets ?? m.area, m.sheets !== null ? "лист" : "м²", null);
  }
  for (const e of q.edgeBands) line("edge", e.name, e.length, "м", list.edgeBands[e.id] ?? null);
  for (const h of q.hardware) {
    const price = (h.variant !== null ? list.hardware[`${h.id}:${h.variant}`] : undefined) ?? list.hardware[h.id] ?? null;
    line("hardware", h.name, h.quantity, h.unit, price);
  }

  const materials = lines.reduce((a, l) => a + (l.amount ?? 0), 0);
  const k = list.coefficient;
  const price = k === null ? null : Math.round(materials * k);
  return { lines, materials, coefficient: k, work: price === null ? null : price - materials, price, missing };
}
