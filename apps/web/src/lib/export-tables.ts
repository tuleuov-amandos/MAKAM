import type { Calculation, Catalogue, MaterialCutting } from "@makam/calculation-engine";
import { cutSize } from "@makam/calculation-engine";
import type { Table } from "@makam/export";
import type { PriceResult } from "@makam/pricing";

const GROUP_LABELS: Record<PriceResult["lines"][number]["group"], string> = {
  material: "Материалы",
  edge: "Кромка",
  hardware: "Фурнитура",
};

/**
 * Tables of a calculation for export (Excel, CSV): the parts list with edges
 * and cut sizes, summaries, the cutting layout and the cost. Parts the
 * technologist excluded are left out.
 */
export function calculationTables(
  calculation: Calculation,
  catalogue: Catalogue,
  plan: readonly MaterialCutting[],
  subtractEdge: boolean | null,
  price: PriceResult | null,
): Table[] {
  const band = (id: string | null) => (id ? (catalogue.edgeBands.find((e) => e.id === id)?.name ?? id) : "");
  const parts = calculation.parts.filter((p) => !p.excluded && p.quantity > 0);
  const withCut = subtractEdge !== null;
  const tables: Table[] = [
    {
      name: "Детали",
      rows: [
        ["№", "Шкаф", "Деталь", "Материал", "Длина, мм", "Ширина, мм", "Кол-во", "Кромка Д1", "Кромка Д2", "Кромка Ш1", "Кромка Ш2",
          ...(withCut ? ["Раскрой длина, мм", "Раскрой ширина, мм"] : []), "Примечание"],
        ...parts.map((p, i) => {
          const cut = withCut ? cutSize(p, catalogue, subtractEdge) : null;
          return [
            i + 1, p.cabinet, p.name, p.materialName, p.length, p.width, p.quantity,
            band(p.edges.length1), band(p.edges.length2), band(p.edges.width1), band(p.edges.width2),
            ...(cut ? [cut.length, cut.width] : []),
            p.calculated === null ? "добавлена вручную" : p.corrected ? "исправлена технологом" : "",
          ];
        }),
      ],
    },
    {
      name: "Материалы",
      rows: [["Материал", "Толщина, мм", "Площадь, м²", "Деталей"], ...calculation.summary.materials.map((m) => [m.name, m.thickness, m.area, m.parts])],
    },
    { name: "Кромка", rows: [["Кромка", "Длина, м"], ...calculation.summary.edges.map((e) => [e.name, e.length])] },
    { name: "Фурнитура", rows: [["Позиция", "Кол-во", "Ед."], ...calculation.summary.hardware.map((h) => [h.name, h.quantity, h.unit])] },
  ];
  const cutting = plan.filter((m) => m.result && m.sheet);
  if (cutting.length > 0) {
    tables.push({
      name: "Раскрой",
      rows: [
        ["Материал", "Лист", "Размер листа, мм", "Деталь", "X, мм", "Y, мм", "Длина, мм", "Ширина, мм", "Повёрнута"],
        ...cutting.flatMap((m) =>
          m.result!.sheets.flatMap((s, i) =>
            s.placements.map((p) => [m.name, i + 1, `${m.sheet!.length} × ${m.sheet!.width}`, p.label, p.x, p.y, p.length, p.width, p.rotated ? "да" : ""]),
          ),
        ),
        ...cutting.flatMap((m) => m.result!.unplaced.map((u) => [m.name, "не помещается", "", u.label, null, null, u.length, u.width, `${u.count} шт.`])),
      ],
    });
  }
  if (price) {
    tables.push({
      name: "Себестоимость",
      rows: [
        ["Группа", "Позиция", "Кол-во", "Ед.", "Цена, ₸", "Сумма, ₸"],
        ...price.lines.map((l) => [GROUP_LABELS[l.group], l.name, l.quantity, l.unit, l.unitPrice, l.amount ?? "нет цены"]),
        [],
        ["", "Материалы", null, null, null, price.materials],
        ...(price.price === null
          ? [["", "Коэффициент не задан в прайсе — цены нет"]]
          : [
              ["", `Работы, услуги, доставка (коэффициент ${String(price.coefficient).replace(".", ",")})`, null, null, null, price.work],
              ["", "Цена для клиента", null, null, null, price.price],
            ]),
        ...(price.missing.length > 0 ? [["", `Нет цены: ${price.missing.join(", ")} — итог неполный`]] : []),
      ],
    });
  }
  return tables;
}

/** A file name without characters that file systems reject. */
export function fileName(name: string, ext: string): string {
  return `${name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "проект"}.${ext}`;
}

/** Download bytes or text as a file in the browser. */
export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
