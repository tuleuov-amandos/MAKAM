import { kitchenParts } from "@makam/cabinet-library";
import type { ProjectDocument } from "@makam/domain";
import { cabinetParts, type EdgeRole, type HardwareRole, type MaterialRole, type PartRole } from "./cabinet";
import { productionSettingsSchema, type Catalogue, type ProductionSettings } from "./settings";

/** A line of the parts list (one kind of part of one cabinet). */
export interface PartLine {
  /** Stable key for the technologist's corrections: `<item id>:<role>`, `worktop:<n>`, `extra:<id>`. */
  key: string;
  itemId: string | null;
  /** Cabinet label: number on the list and name, e.g. "3. Нижний шкаф". */
  cabinet: string;
  role: PartRole;
  name: string;
  materialId: string;
  materialName: string;
  length: number;
  width: number;
  quantity: number;
  /** Edge band id on each side, or null. */
  edges: { length1: string | null; length2: string | null; width1: string | null; width2: string | null };
  /** Values from the formulas, before corrections (null for parts added by hand). */
  calculated: { length: number; width: number; quantity: number } | null;
  /** Changed by the technologist. */
  corrected: boolean;
  /** Left out by the technologist: shown, but not counted. */
  excluded: boolean;
}

export interface HardwareLine {
  key: string;
  itemId: string | null;
  cabinet: string;
  hardwareId: string;
  /** E.g. runner length; part of the name. */
  variant: string | null;
  name: string;
  unit: string;
  quantity: number;
  extra: boolean;
}

export interface Problem {
  itemId: string | null;
  cabinet: string;
  message: string;
}

export interface Summary {
  /** Area of parts per material, m² (3 decimals). */
  materials: { materialId: string; name: string; thickness: number; area: number; parts: number }[];
  /** Edge band per type, m (2 decimals), with the trimming allowance. */
  edges: { edgeBandId: string; name: string; length: number }[];
  hardware: { hardwareId: string; variant: string | null; name: string; unit: string; quantity: number }[];
}

export interface Calculation {
  parts: PartLine[];
  hardware: HardwareLine[];
  problems: Problem[];
  summary: Summary;
}

export type CalculationResult =
  | { ok: true; calculation: Calculation }
  /** Settings are missing or refer to catalogue entries that do not exist. */
  | { ok: false; missing: string[] };

const MATERIAL_LABELS: Record<MaterialRole, string> = {
  carcass: "материал корпуса",
  back: "материал задней стенки",
  front: "материал фасадов",
  drawerBox: "материал короба ящика",
  drawerBottom: "материал дна ящика",
  worktop: "материал столешницы",
  plinth: "материал цоколя",
};
const HARDWARE_LABELS: Record<HardwareRole, string> = {
  hinge: "петли",
  slide: "направляющие",
  leg: "опоры",
  shelfSupport: "полкодержатели",
  handle: "ручки",
  lift: "подъёмный механизм",
};
const EDGE_LABELS: Record<EdgeRole, string> = {
  visible: "кромка видимых торцов",
  hidden: "кромка невидимых торцов",
  front: "кромка фасадов",
};

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Settings problems in the user's language; empty when the settings can be used. */
export function checkSettings(input: unknown, catalogue: Catalogue): { settings: ProductionSettings | null; missing: string[] } {
  const parsed = productionSettingsSchema.safeParse(input);
  if (!parsed.success) return { settings: null, missing: ["Параметры производства не заполнены или заполнены не полностью"] };
  const s = parsed.data;
  const missing: string[] = [];
  for (const [role, id] of Object.entries(s.materials) as [MaterialRole, string][]) {
    if (!catalogue.materials.some((m) => m.id === id)) missing.push(`Не найден ${MATERIAL_LABELS[role]}`);
  }
  for (const [role, id] of Object.entries(s.hardware) as [HardwareRole, string | null][]) {
    if (id !== null && !catalogue.hardware.some((h) => h.id === id)) missing.push(`Не найдена фурнитура: ${HARDWARE_LABELS[role]}`);
  }
  for (const [role, id] of Object.entries(s.edges) as [EdgeRole, string | null][]) {
    if (id !== null && !catalogue.edgeBands.some((e) => e.id === id)) missing.push(`Не найдена ${EDGE_LABELS[role]}`);
  }
  return { settings: missing.length === 0 ? s : null, missing };
}

/**
 * Parts list, hardware and summary for a project: cabinets from the library,
 * the countertop and the plinth (by the kitchen settings), then the
 * technologist's corrections. Plain boxes are reported as not calculated.
 */
export function calculateProject(doc: ProjectDocument, settingsInput: unknown, catalogue: Catalogue): CalculationResult {
  const { settings: s, missing } = checkSettings(settingsInput, catalogue);
  if (!s) return { ok: false, missing };

  const material = (id: string) => catalogue.materials.find((m) => m.id === id)!;
  const hw = (id: string) => catalogue.hardware.find((h) => h.id === id)!;
  const materialOf = (role: MaterialRole) => material(s.materials[role]);
  const edgeId = (role: EdgeRole | null) => (role ? s.edges[role] : null);
  const thicknesses = {
    carcass: materialOf("carcass").thickness,
    back: materialOf("back").thickness,
    front: materialOf("front").thickness,
    drawerBox: materialOf("drawerBox").thickness,
  };

  const parts: PartLine[] = [];
  const hardware: HardwareLine[] = [];
  const problems: Problem[] = [];

  doc.items.forEach((item, index) => {
    const cabinet = `${index + 1}. ${item.name}`;
    if (item.kind === "appliance") return;
    if (!item.config) {
      problems.push({ itemId: item.id, cabinet, message: "Габаритный блок не рассчитывается: замените его шкафом из каталога" });
      return;
    }
    const r = cabinetParts(item, item.config, s, thicknesses);
    for (const p of r.parts) {
      const m = materialOf(p.material);
      parts.push({
        key: `${item.id}:${p.role}`,
        itemId: item.id,
        cabinet,
        role: p.role,
        name: p.name,
        materialId: m.id,
        materialName: m.name,
        length: p.length,
        width: p.width,
        quantity: p.quantity,
        edges: {
          length1: edgeId(p.edges.length1),
          length2: edgeId(p.edges.length2),
          width1: edgeId(p.edges.width1),
          width2: edgeId(p.edges.width2),
        },
        calculated: { length: p.length, width: p.width, quantity: p.quantity },
        corrected: false,
        excluded: false,
      });
    }
    for (const h of r.hardware) {
      const info = hw(s.hardware[h.hardware]!);
      hardware.push({
        key: `${item.id}:${h.hardware}${h.variant ? `:${h.variant}` : ""}`,
        itemId: item.id,
        cabinet,
        hardwareId: info.id,
        variant: h.variant,
        name: h.variant ? `${info.name} ${h.variant}` : info.name,
        unit: info.unit,
        quantity: h.quantity,
        extra: false,
      });
    }
    for (const message of r.problems) problems.push({ itemId: item.id, cabinet, message });
  });

  // Countertop and plinth pieces from the same runs the 3D view shows.
  const kitchen = kitchenParts(doc.items, doc.kitchen);
  let worktops = 0;
  let plinths = 0;
  for (const k of kitchen) {
    if (k.kind === "cornice") continue;
    const isTop = k.kind === "countertop";
    const n = isTop ? ++worktops : ++plinths;
    const m = materialOf(isTop ? "worktop" : "plinth");
    const length = Math.round(k.rect.width);
    const width = isTop ? Math.round(k.rect.depth) : k.height - s.plinth.floorClearance;
    if (width <= 0) {
      problems.push({ itemId: null, cabinet: "Цоколь", message: "Цоколь не помещается: зазор до пола больше высоты опор" });
      continue;
    }
    parts.push({
      key: `${isTop ? "worktop" : "plinth"}:${n}`,
      itemId: null,
      cabinet: isTop ? `Столешница ${n}` : `Цоколь ${n}`,
      role: isTop ? "worktop" : "plinth",
      name: isTop ? "Столешница" : "Цоколь",
      materialId: m.id,
      materialName: m.name,
      length,
      width,
      quantity: 1,
      edges: { length1: null, length2: null, width1: null, width2: null },
      calculated: { length, width, quantity: 1 },
      corrected: false,
      excluded: false,
    });
  }
  if (doc.kitchen.cornice.enabled && kitchen.some((k) => k.kind === "cornice")) {
    problems.push({ itemId: null, cabinet: "Карниз", message: "Карниз не рассчитывается: добавьте его вручную как деталь" });
  }

  // The technologist's corrections.
  const adj = doc.calculation;
  for (const line of parts) {
    const o = adj.overrides[line.key];
    if (!o) continue;
    line.length = o.length ?? line.length;
    line.width = o.width ?? line.width;
    line.quantity = o.quantity ?? line.quantity;
    line.excluded = o.excluded ?? false;
    line.corrected = true;
  }
  for (const line of hardware) {
    const o = adj.overrides[line.key];
    if (o?.quantity !== undefined) line.quantity = o.quantity;
    if (o?.excluded) line.quantity = 0;
  }
  for (const e of adj.extraParts) {
    const m = catalogue.materials.find((x) => x.id === e.materialId);
    if (!m) {
      problems.push({ itemId: null, cabinet: "Добавлено вручную", message: `${e.name}: материал не найден в каталоге` });
      continue;
    }
    parts.push({
      key: `extra:${e.id}`,
      itemId: null,
      cabinet: "Добавлено вручную",
      role: "extra",
      name: e.name,
      materialId: m.id,
      materialName: m.name,
      length: e.length,
      width: e.width,
      quantity: e.quantity,
      edges: { length1: null, length2: null, width1: null, width2: null },
      calculated: null,
      corrected: true,
      excluded: false,
    });
  }
  for (const e of adj.extraHardware) {
    const info = catalogue.hardware.find((h) => h.id === e.hardwareId);
    if (!info) {
      problems.push({ itemId: null, cabinet: "Добавлено вручную", message: "Фурнитура не найдена в каталоге" });
      continue;
    }
    hardware.push({
      key: `extra:${e.id}`,
      itemId: null,
      cabinet: "Добавлено вручную",
      hardwareId: info.id,
      variant: null,
      name: info.name,
      unit: info.unit,
      quantity: e.quantity,
      extra: true,
    });
  }

  return { ok: true, calculation: { parts, hardware, problems, summary: summarize(parts, hardware, catalogue, s) } };
}

/**
 * Summary: area per material = Σ length × width × quantity; edge band per type
 * = Σ (edge length + allowance) × quantity over edged sides; hardware per name.
 * Excluded parts are not counted.
 */
export function summarize(parts: readonly PartLine[], hardware: readonly HardwareLine[], catalogue: Catalogue, s: ProductionSettings): Summary {
  const materials = new Map<string, { area: number; parts: number }>();
  const edges = new Map<string, number>();
  for (const p of parts) {
    if (p.excluded || p.quantity === 0) continue;
    const m = materials.get(p.materialId) ?? { area: 0, parts: 0 };
    m.area += p.length * p.width * p.quantity;
    m.parts += p.quantity;
    materials.set(p.materialId, m);
    const sides: [string | null, number][] = [
      [p.edges.length1, p.length],
      [p.edges.length2, p.length],
      [p.edges.width1, p.width],
      [p.edges.width2, p.width],
    ];
    for (const [id, len] of sides) {
      if (id) edges.set(id, (edges.get(id) ?? 0) + (len + s.edgeAllowance) * p.quantity);
    }
  }
  const hw = new Map<string, Summary["hardware"][number]>();
  for (const h of hardware) {
    const line = hw.get(h.name) ?? { hardwareId: h.hardwareId, variant: h.variant, name: h.name, unit: h.unit, quantity: 0 };
    line.quantity += h.quantity;
    hw.set(h.name, line);
  }
  return {
    materials: [...materials].map(([id, v]) => {
      const m = catalogue.materials.find((x) => x.id === id)!;
      return { materialId: id, name: m.name, thickness: m.thickness, area: round(v.area / 1e6, 3), parts: v.parts };
    }),
    edges: [...edges].map(([id, mm]) => ({
      edgeBandId: id,
      name: catalogue.edgeBands.find((e) => e.id === id)?.name ?? id,
      length: round(mm / 1000, 2),
    })),
    hardware: [...hw.values()].filter((h) => h.quantity > 0),
  };
}
