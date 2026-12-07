import { kitchenParts } from "@makam/cabinet-library";
import type { ProjectDocument } from "@makam/domain";
import type { Catalogue } from "./settings";

/**
 * Quick estimate of sheet materials for the PRICE of a kitchen (not for
 * production): areas from the outer sizes of each cabinet, plus a waste share,
 * turned into whole sheets. Work, cutting, assembly and delivery are in the
 * price list's coefficient. Materials and the waste share are chosen by the
 * company; there are no production values in the code.
 *
 * Per cabinet (W × D × H — width, depth, height on the plan, mm):
 *   carcass = 2·H·D (sides) + 2·W·D (bottom, top) + shelves·W·D;
 *   back    = W·H;
 *   fronts  = Wf·H, Wf = W minus the blind part of a corner cabinet (none for open shelves).
 * Countertop: length × depth of each run (with the overhang); plinth: length × height
 * (the same runs the 3D view draws).
 * Per material: area × (1 + waste % / 100); sheets = ⌈that area / sheet area⌉
 * when the material has a sheet size.
 * The outer sizes slightly overstate the parts (no thickness, gaps or rails):
 * the estimate errs on the side of more material.
 */
export interface EstimateSettings {
  carcass: string | null;
  front: string | null;
  back: string | null;
  worktop: string | null;
  plinth: string | null;
  /** Waste and trimming, % of the parts' area. */
  wastePercent: number | null;
}

export interface EstimateLine {
  materialId: string;
  name: string;
  /** m², 3 decimals: parts, and with the waste share. */
  partsArea: number;
  area: number;
  /** Whole sheets, or null without a sheet size. */
  sheets: number | null;
  sheet: { length: number; width: number } | null;
}

export type EstimateResult =
  | { ok: true; lines: EstimateLine[]; notes: string[] }
  | { ok: false; missing: string[] };

const ROLE_NAMES = { carcass: "материал корпуса", front: "материал фасадов", back: "материал задней стенки" } as const;
const m3 = (v: number) => Math.round(v * 1000) / 1000;

export function estimateMaterials(doc: ProjectDocument, s: EstimateSettings, catalogue: Catalogue): EstimateResult {
  const material = (id: string | null) => (id ? catalogue.materials.find((m) => m.id === id) ?? null : null);
  const missing: string[] = [];
  for (const role of ["carcass", "front", "back"] as const) {
    if (!s[role]) missing.push(`Не выбран ${ROLE_NAMES[role]}`);
    else if (!material(s[role])) missing.push(`Не найден ${ROLE_NAMES[role]} (материал в архиве?)`);
  }
  if (s.wastePercent === null) missing.push("Не задан процент отхода");
  if (missing.length > 0) return { ok: false, missing };

  const area = new Map<string, number>(); // mm²
  const add = (id: string, mm2: number) => area.set(id, (area.get(id) ?? 0) + mm2);
  const notes: string[] = [];

  doc.items.forEach((item, i) => {
    if (item.kind === "appliance") return;
    if (!item.config) {
      notes.push(`${i + 1}. ${item.name}: габаритный блок не учтён — замените шкафом из каталога`);
      return;
    }
    const { width: W, depth: D, height: H } = item;
    const shelves = item.config.front === "drawers" ? 0 : item.config.shelves;
    add(s.carcass!, 2 * H * D + 2 * W * D + shelves * W * D);
    add(s.back!, W * H);
    if (item.config.front !== "open") add(s.front!, (W - (item.config.blind?.width ?? 0)) * H);
  });

  for (const k of kitchenParts(doc.items, doc.kitchen)) {
    if (k.kind !== "countertop" && k.kind !== "plinth") continue;
    const id = k.kind === "countertop" ? s.worktop : s.plinth;
    if (!id || !material(id)) {
      const note = k.kind === "countertop" ? "Столешница не учтена: не выбран материал" : "Цоколь не учтён: не выбран материал";
      if (!notes.includes(note)) notes.push(note);
      continue;
    }
    add(id, k.kind === "countertop" ? k.rect.width * k.rect.depth : k.rect.width * k.height);
  }

  const lines: EstimateLine[] = [];
  for (const [id, mm2] of area) {
    const m = material(id)!;
    const parts = mm2 / 1e6;
    const withWaste = parts * (1 + s.wastePercent! / 100);
    const sheet = m.sheetLength && m.sheetWidth ? { length: m.sheetLength, width: m.sheetWidth } : null;
    lines.push({
      materialId: id,
      name: m.name,
      partsArea: m3(parts),
      area: m3(withWaste),
      sheets: sheet ? Math.ceil(m3(withWaste) / ((sheet.length * sheet.width) / 1e6)) : null,
      sheet,
    });
  }
  return { ok: true, lines, notes };
}
