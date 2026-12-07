import { cutSheets, type CutPart, type CuttingResult } from "@makam/cutting-optimizer";
import type { Calculation, PartLine } from "./calculate";
import type { Catalogue, ProductionSettings } from "./settings";

/**
 * Cutting layout per material (Этап 4), from the parts list.
 *
 * Cut size: the finished size, made smaller by the thickness of the edge
 * bands on the opposite sides when `cutting.subtractEdgeThickness` is on:
 *   cut length = length − round((band on width1 + band on width2) / 10)   (tenths of mm → mm)
 *   cut width  = width  − round((band on length1 + band on length2) / 10)
 * Parts of a material with a grain are not turned.
 */
export interface MaterialCutting {
  materialId: string;
  name: string;
  /** Why there is no layout (no sheet size, no cutting settings), or null. */
  reason: string | null;
  sheet: { length: number; width: number } | null;
  result: CuttingResult | null;
}

export function cutSize(part: Pick<PartLine, "length" | "width" | "edges">, catalogue: Catalogue, subtract: boolean): { length: number; width: number } {
  if (!subtract) return { length: part.length, width: part.width };
  const t = (id: string | null) => (id ? (catalogue.edgeBands.find((e) => e.id === id)?.thicknessTenthMm ?? 0) : 0);
  return {
    length: part.length - Math.round((t(part.edges.width1) + t(part.edges.width2)) / 10),
    width: part.width - Math.round((t(part.edges.length1) + t(part.edges.length2)) / 10),
  };
}

export function cuttingPlan(calculation: Calculation, catalogue: Catalogue, settings: ProductionSettings): MaterialCutting[] {
  const byMaterial = new Map<string, PartLine[]>();
  for (const p of calculation.parts) {
    if (p.excluded || p.quantity === 0) continue;
    byMaterial.set(p.materialId, [...(byMaterial.get(p.materialId) ?? []), p]);
  }
  return [...byMaterial].map(([materialId, parts]) => {
    const m = catalogue.materials.find((x) => x.id === materialId)!;
    const base = { materialId, name: m.name };
    if (!settings.cutting) return { ...base, reason: "Не заданы пропил и обрезка (параметры производства)", sheet: null, result: null };
    if (!m.sheetLength || !m.sheetWidth) return { ...base, reason: "Не задан размер листа материала", sheet: null, result: null };
    const cutParts: CutPart[] = parts.map((p) => ({
      key: p.key,
      label: `${p.cabinet}: ${p.name}`,
      ...cutSize(p, catalogue, settings.cutting!.subtractEdgeThickness),
      quantity: p.quantity,
      rotatable: !m.grain,
    }));
    const sheet = { length: m.sheetLength, width: m.sheetWidth };
    return { ...base, reason: null, sheet, result: cutSheets({ ...sheet, trim: settings.cutting.trim, kerf: settings.cutting.kerf }, cutParts) };
  });
}

/**
 * Quantities for pricing: area and sheets per material, edge band, hardware,
 * sheets cut and the number of cabinets (items with calculated parts).
 */
export function projectQuantities(calculation: Calculation, plan: readonly MaterialCutting[]) {
  // Sheets count only when every part of the material is on the layout; otherwise pricing uses the area.
  const sheets = (id: string) => {
    const r = plan.find((p) => p.materialId === id)?.result;
    return r && r.unplaced.length === 0 ? r.sheets.length : null;
  };
  const cabinets = new Set(calculation.parts.filter((p) => p.itemId !== null && !p.excluded).map((p) => p.itemId)).size;
  return {
    materials: calculation.summary.materials.map((m) => ({ id: m.materialId, name: m.name, area: m.area, sheets: sheets(m.materialId) })),
    edgeBands: calculation.summary.edges.map((e) => ({ id: e.edgeBandId, name: e.name, length: e.length })),
    hardware: calculation.summary.hardware.map((h) => ({ id: h.hardwareId, variant: h.variant, name: h.name, unit: h.unit, quantity: h.quantity })),
    sheetsCut: plan.reduce((a, p) => a + (p.result?.sheets.length ?? 0), 0),
    cabinets,
  };
}
