import { z } from "zod";

/**
 * Quick price of a kitchen by Makam's tariffs (их прайс-лист для клиентов),
 * ported from the earlier MAKAM calculator (`src/engine/kitchen.js`). All
 * tariffs are CLIENT prices in whole tenge, entered by the company; none are in
 * the code.
 *
 *   kitchen   = running metres × tariff of the material (per пог. м);
 *   tall      = Σ front area (width × height, m²) of tall cabinets × tariff per m²;
 *   sides     = (visible sides − 1) × price of a side panel (one side is included);
 *   milling   = running metres × surcharge of the milling (standard: none);
 *   backlight = first metre + each further metre (part of a metre counts as its share)
 *               + power blocks × price;
 *   extras    = quantity × price (drawers, mechanisms, stone worktop, mirrors…);
 *   total     = Σ lines, rounded to `roundTo` tenge.
 * Every line is rounded to whole tenge.
 */

const tenge = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(60);
const name = z.string().trim().min(1, "Укажите название").max(120);

export const TARIFF_UNITS = ["шт", "пог. м", "м²"] as const;
export type TariffUnit = (typeof TARIFF_UNITS)[number];

export const kitchenTariffSchema = z.object({
  materials: z
    .array(z.object({ id, name, perMeter: tenge, tallPerSquareMeter: tenge, sidePanel: tenge }))
    .min(1, "Нужен хотя бы один материал"),
  milling: z.array(z.object({ id, name, perMeter: tenge })),
  backlight: z.object({ firstMeter: tenge, nextMeter: tenge, powerBlock: tenge }).nullable(),
  extras: z.array(z.object({ id, name, unit: z.enum(TARIFF_UNITS), price: tenge })),
  /** Total rounded to this many tenge, e.g. 1000. */
  roundTo: z.number().int().min(1).max(1_000_000),
});
export type KitchenTariff = z.infer<typeof kitchenTariffSchema>;

/** What the design gives (lengths in mm) and what the user chose in the editor. */
export interface TariffInput {
  materialId: string | null;
  millingId: string | null;
  /** Running length of the kitchen, mm. */
  length: number;
  /** Tall cabinets: front width and height, mm. */
  tall: { width: number; height: number }[];
  visibleSides: number;
  /** Backlight length, mm. */
  backlight: number;
  powerBlocks: number;
  /** Extra id → quantity in the extra's unit. */
  extras: Record<string, number>;
}

export interface TariffLine {
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  amount: number;
}

export type TariffResult =
  | { ok: true; lines: TariffLine[]; sum: number; total: number }
  | { ok: false; reason: string };

/** Quantity shown on a line: at most 3 decimals. */
const q3 = (v: number) => Math.round(v * 1000) / 1000;

export function tariffPrice(tariff: KitchenTariff, input: TariffInput): TariffResult {
  const material = tariff.materials.find((m) => m.id === input.materialId);
  if (!material) return { ok: false, reason: "Выберите материал" };
  const lines: TariffLine[] = [];
  const add = (name: string, quantity: number, unit: string, unitPrice: number, amount = quantity * unitPrice) => {
    if (quantity > 0) lines.push({ name, quantity: q3(quantity), unit, unitPrice, amount: Math.round(amount) });
  };

  const meters = input.length / 1000;
  add(`Кухня, ${material.name}`, meters, "пог. м", material.perMeter);
  const tallArea = input.tall.reduce((s, t) => s + (t.width * t.height) / 1e6, 0);
  add(`Высокие шкафы (${input.tall.length}), площадь фасада`, tallArea, "м²", material.tallPerSquareMeter);
  add("Видимые боковины сверх одной", Math.max(0, input.visibleSides - 1), "шт", material.sidePanel);
  const milling = tariff.milling.find((m) => m.id === input.millingId);
  if (milling) add(`Фрезеровка: ${milling.name}`, meters, "пог. м", milling.perMeter);
  if (tariff.backlight) {
    const b = tariff.backlight;
    const m = input.backlight / 1000;
    if (m > 0) add("Подсветка", m, "пог. м", b.firstMeter, b.firstMeter + Math.max(0, m - 1) * b.nextMeter);
    add("Блок питания подсветки", input.powerBlocks, "шт", b.powerBlock);
  }
  for (const e of tariff.extras) add(e.name, input.extras[e.id] ?? 0, e.unit, e.price);

  const sum = lines.reduce((s, l) => s + l.amount, 0);
  return { ok: true, lines, sum, total: Math.round(sum / tariff.roundTo) * tariff.roundTo };
}

/**
 * Tariff from the price file of the earlier MAKAM calculator (`prices.json`,
 * «Скопировать прайс»). It stored cost = client price × (1 − margin); the
 * client price is cost / (1 − margin), whole tenge. Extras kept the client price.
 * Returns null when the file has no kitchen prices.
 */
export function tariffFromLegacyPrices(input: unknown): KitchenTariff | null {
  const legacy = legacySchema.safeParse(input);
  if (!legacy.success) return null;
  const { kitchen: k, margin, roundTo } = legacy.data;
  const client = (cost: number) => Math.round(cost / (1 - margin));
  const unit = (u: string): TariffUnit => (u.startsWith("пог") ? "пог. м" : u.startsWith("м") ? "м²" : "шт");
  return kitchenTariffSchema.parse({
    materials: Object.entries(k.materials).map(([key, m]) => ({
      id: key,
      name: m.name,
      perMeter: client(m.perM),
      tallPerSquareMeter: client(m.tallPerM2),
      sidePanel: client(m.sidePanel),
    })),
    milling: Object.entries(k.milling).map(([key, m]) => ({ id: key, name: m.name, perMeter: client(m.perM) })),
    backlight: { firstMeter: client(k.backlight.firstM), nextMeter: client(k.backlight.nextM), powerBlock: client(k.backlight.powerBlock) },
    extras: k.extras.map((e) => ({ id: e.id, name: e.name, unit: unit(e.unit), price: Math.round(e.price) })),
    roundTo,
  });
}

const cost = z.number().min(0);
const legacySchema = z.object({
  margin: z.number().min(0).max(0.99),
  roundTo: z.number().int().min(1),
  kitchen: z.object({
    materials: z.record(z.string(), z.object({ name: z.string(), perM: cost, tallPerM2: cost, sidePanel: cost })),
    milling: z.record(z.string(), z.object({ name: z.string(), perM: cost })),
    backlight: z.object({ firstM: cost, nextM: cost, powerBlock: cost }),
    extras: z.array(z.object({ id: z.string(), name: z.string(), unit: z.string(), price: cost })),
  }),
});
