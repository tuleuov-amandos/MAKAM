import { z } from "zod";

/**
 * Cost and price of a project in KZT (whole tenge) from a price list.
 * Prices are entered by the user (stored in the database); there are none in
 * the code. A position without a price is listed as missing, and the total is
 * then marked incomplete instead of being understated silently.
 *
 *   material: sheets × price per sheet (when the cutting layout is known and a
 *             sheet price is set), otherwise area (m²) × price per m²;
 *   edge band: length (m) × price per metre;
 *   hardware: quantity × price per unit (a price for a variant, e.g. a runner
 *             length, takes precedence over the price of the item);
 *   services (optional): cutting per sheet, edging per metre, assembly per cabinet;
 *   price = cost + round(cost × markup% / 100).
 * Every line is rounded to whole tenge.
 */

const tenge = z.number().int().min(0).max(1_000_000_000);

export const priceListSchema = z.object({
  markupPercent: z.number().int().min(0).max(1000),
  materials: z.record(z.string(), z.object({ perSheet: tenge.nullable(), perSquareMeter: tenge.nullable() })),
  edgeBands: z.record(z.string(), tenge),
  /** Key: hardware id, or `<hardware id>:<variant>` for a variant. */
  hardware: z.record(z.string(), tenge),
  services: z.object({
    cuttingPerSheet: tenge.nullable(),
    edgingPerMeter: tenge.nullable(),
    assemblyPerCabinet: tenge.nullable(),
  }),
});
export type PriceList = z.infer<typeof priceListSchema>;

export function emptyPriceList(): PriceList {
  return { markupPercent: 0, materials: {}, edgeBands: {}, hardware: {}, services: { cuttingPerSheet: null, edgingPerMeter: null, assemblyPerCabinet: null } };
}

export interface Quantities {
  /** Sheets from the cutting layout, or null if there is none for the material. */
  materials: { id: string; name: string; area: number; sheets: number | null }[];
  /** Metres. */
  edgeBands: { id: string; name: string; length: number }[];
  hardware: { id: string; variant: string | null; name: string; unit: string; quantity: number }[];
  /** Sheets cut in total (for the cutting service), cabinets to assemble. */
  sheetsCut: number;
  cabinets: number;
}

export type PriceGroup = "material" | "edge" | "hardware" | "service";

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
  /** Sum of the lines with a price. */
  cost: number;
  markup: number;
  price: number;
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
  const s = list.services;
  if (s.cuttingPerSheet !== null && q.sheetsCut > 0) line("service", "Распил", q.sheetsCut, "лист", s.cuttingPerSheet);
  const edgeMetres = Math.round(q.edgeBands.reduce((a, e) => a + e.length, 0) * 100) / 100;
  if (s.edgingPerMeter !== null && edgeMetres > 0) line("service", "Кромкование", edgeMetres, "м", s.edgingPerMeter);
  if (s.assemblyPerCabinet !== null && q.cabinets > 0) line("service", "Сборка", q.cabinets, "шкаф", s.assemblyPerCabinet);

  const cost = lines.reduce((a, l) => a + (l.amount ?? 0), 0);
  const markup = Math.round((cost * list.markupPercent) / 100);
  return { lines, cost, markup, price: cost + markup, missing };
}
