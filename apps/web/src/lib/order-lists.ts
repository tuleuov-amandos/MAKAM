import { cutSize, type Calculation, type Catalogue, type EstimateLine, type MaterialCutting } from "@makam/calculation-engine";

/** Number with a decimal comma, as in Russian documents. */
const num = (n: number) => String(n).replace(".", ",");

/** Share of the sheets not covered by parts (trim, kerf, offcuts), whole percent. */
export function wastePercent(cutting: MaterialCutting): number | null {
  const r = cutting.result;
  if (!r || r.sheets.length === 0) return null;
  return Math.round((1 - r.utilisation) * 100);
}

/**
 * Plain-text list of what to buy: sheets per material (from the cutting layout,
 * or area when there is no layout), edge band in metres, hardware. For a message
 * to a supplier or a note; prices are not part of it.
 */
export function materialsText(projectName: string, calculation: Calculation, plan: readonly MaterialCutting[]): string {
  const lines = [`Список материалов — ${projectName}`, "", "Листовые материалы:"];
  for (const m of calculation.summary.materials) {
    const cutting = plan.find((p) => p.materialId === m.materialId);
    const r = cutting?.result;
    if (cutting && r && r.sheets.length > 0 && r.unplaced.length === 0 && cutting.sheet) {
      const waste = wastePercent(cutting);
      lines.push(`- ${m.name}: ${r.sheets.length} л. ${cutting.sheet.length}×${cutting.sheet.width} мм (отход ${waste}%)`);
    } else {
      lines.push(`- ${m.name}: ${num(m.area)} м² деталей (нет карты раскроя)`);
    }
  }
  if (calculation.summary.edges.length > 0) {
    lines.push("", "Кромка (с запасом на торцы):");
    for (const e of calculation.summary.edges) lines.push(`- ${e.name}: ${num(e.length)} м`);
  }
  if (calculation.summary.hardware.length > 0) {
    lines.push("", "Фурнитура:");
    for (const h of calculation.summary.hardware) lines.push(`- ${h.name}: ${num(h.quantity)} ${h.unit}`);
  }
  return lines.join("\n");
}

/**
 * Parts for the saw, tab-separated (pastes into a spreadsheet as columns):
 * name, cut length and width (edge thickness subtracted when the setting says so),
 * quantity, material, cabinet. Excluded parts are left out.
 */
export function cutListText(calculation: Calculation, catalogue: Catalogue, subtractEdge: boolean): string {
  const rows = [["Деталь", "Длина", "Ширина", "Кол-во", "Материал", "Шкаф"].join("\t")];
  for (const p of calculation.parts) {
    if (p.excluded || p.quantity === 0) continue;
    const size = cutSize(p, catalogue, subtractEdge);
    rows.push([p.name, size.length, size.width, p.quantity, p.materialName, p.cabinet].join("\t"));
  }
  return rows.join("\n");
}

/** Plain-text list of sheet materials from the quick estimate by area (for a supplier or a note). */
export function estimateText(projectName: string, lines: readonly EstimateLine[], wastePercent: number): string {
  const out = [`Список материалов — ${projectName}`, `(по площади деталей + ${wastePercent}% на отход)`, ""];
  for (const l of lines) {
    out.push(
      l.sheets !== null && l.sheet
        ? `- ${l.name}: ${l.sheets} л. ${l.sheet.length}×${l.sheet.width} мм (${num(l.area)} м²)`
        : `- ${l.name}: ${num(l.area)} м²`,
    );
  }
  return out.join("\n");
}
