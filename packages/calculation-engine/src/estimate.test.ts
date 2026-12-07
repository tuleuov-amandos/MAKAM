import { cabinetFromType, cabinetType } from "@makam/cabinet-library";
import { createEmptyProject, type CabinetConfig, type PlacedItem, type ProjectDocument } from "@makam/domain";
import { describe, expect, it } from "vitest";
import { estimateMaterials, type EstimateSettings } from "./estimate";
import type { Catalogue } from "./settings";

// TEST INPUT, not defaults: the company chooses its materials and waste share.
const catalogue: Catalogue = {
  materials: [
    { id: "ldsp16", name: "ЛДСП 16", thickness: 16, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "hdf3", name: "ХДФ 3", thickness: 3, sheetLength: 2800, sheetWidth: 2070, grain: false },
    { id: "mdf18", name: "МДФ 18", thickness: 18, sheetLength: null, sheetWidth: null, grain: false },
    { id: "top38", name: "Столешница 38", thickness: 38, sheetLength: 3050, sheetWidth: 600, grain: false },
  ],
  edgeBands: [],
  hardware: [],
};
const settings: EstimateSettings = { carcass: "ldsp16", front: "mdf18", back: "hdf3", worktop: null, plinth: null, wastePercent: 20 };
const cab = (type: string, config: Partial<CabinetConfig> = {}, x = 300): PlacedItem => {
  const item = cabinetFromType(cabinetType(type)!, { x, y: 280 });
  return { ...item, config: { ...item.config!, ...config } };
};
const doc = (items: PlacedItem[], countertop = false): ProjectDocument => {
  const d = createEmptyProject();
  return {
    ...d,
    items,
    kitchen: { ...d.kitchen, countertop: { ...d.kitchen.countertop, enabled: countertop }, plinth: { ...d.kitchen.plinth, enabled: false } },
  };
};
const lines = (r: ReturnType<typeof estimateMaterials>) => {
  if (!r.ok) throw new Error(r.missing.join("; "));
  return Object.fromEntries(r.lines.map((l) => [l.materialId, [l.partsArea, l.area, l.sheets]]));
};

describe("estimateMaterials (areas for the price)", () => {
  it("control example: base cabinet 600 × 560 × 720, one door, one shelf, waste 20 %", () => {
    // carcass 2·720·560 + 2·600·560 + 600·560 = 1 814 400 mm²; back and front 600·720 = 432 000 mm².
    expect(lines(estimateMaterials(doc([cab("base-door", { shelves: 1 })]), settings, catalogue))).toEqual({
      ldsp16: [1.814, 2.177, 1], // 2.177 m² < one sheet 2800 × 2070 (5.796 m²)
      hdf3: [0.432, 0.518, 1],
      mdf18: [0.432, 0.518, null], // no sheet size: priced by m²
    });
  });

  it("corner cabinet: front only on the open part; drawers: no shelves; open: no front", () => {
    const corner = lines(estimateMaterials(doc([cab("base-corner")]), settings, catalogue));
    expect(corner.mdf18![0]).toBe(0.288); // (1000 − 600) × 720
    const drawers = lines(estimateMaterials(doc([cab("base-drawers", { shelves: 3 })]), settings, catalogue));
    expect(drawers.ldsp16![0]).toBe(1.478); // 2·720·560 + 2·600·560, shelves ignored
    const open = lines(estimateMaterials(doc([cab("base-door", { front: "open", shelves: 0 })]), settings, catalogue));
    expect(open.mdf18).toBeUndefined();
  });

  it("many sheets: whole sheets after the waste share", () => {
    const items = Array.from({ length: 5 }, (_, i) => cab("base-door", { shelves: 1 }, 300 + i * 600));
    // 5 × 1.8144 = 9.072 m² × 1.2 = 10.886 m² → ⌈10.886 / 5.796⌉ = 2 sheets
    expect(lines(estimateMaterials(doc(items), settings, catalogue)).ldsp16).toEqual([9.072, 10.886, 2]);
  });

  it("countertop of the run when its material is chosen, a note otherwise", () => {
    const d = doc([cab("base-door", { shelves: 0 })], true);
    const without = estimateMaterials(d, settings, catalogue);
    expect(without.ok && without.notes).toEqual(["Столешница не учтена: не выбран материал"]);
    const top = lines(estimateMaterials(d, { ...settings, worktop: "top38" }, catalogue)).top38!;
    expect(top[0]).toBe(0.36); // 600 × (560 + 40 overhang)
  });

  it("appliances are skipped; plain boxes are noted; missing settings are listed", () => {
    const fridge = cabinetFromType(cabinetType("fridge")!, { x: 300, y: 330 });
    const box = { ...cab("base-door"), config: null };
    const r = estimateMaterials(doc([fridge, box]), settings, catalogue);
    expect(r.ok && r.lines).toEqual([]);
    expect(r.ok && r.notes[0]).toContain("габаритный блок не учтён");
    expect(estimateMaterials(doc([]), { ...settings, carcass: null, wastePercent: null }, catalogue)).toEqual({
      ok: false,
      missing: ["Не выбран материал корпуса", "Не задан процент отхода"],
    });
  });
});
