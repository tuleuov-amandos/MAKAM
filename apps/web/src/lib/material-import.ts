/**
 * Materials with sheet prices from a table pasted from Excel (tab-separated)
 * or a CSV file (`;` or `,`). The first row names the columns; their order is
 * free. Recognised columns (case and spaces ignored):
 *   Тип (ЛДСП, МДФ, ХДФ, Фанера, Столешница, Другое), Название, Производитель, Артикул,
 *   Длина, Ширина, Толщина (мм), Цена (₸ за лист), Текстура (да/нет).
 * Тип, Название, Толщина are required; the rest may be empty.
 */
/** Same values as MATERIAL_KINDS in catalog.ts (that module is server-only). */
export type MaterialKind = "chipboard" | "mdf" | "hdf" | "plywood" | "worktop" | "other";

export interface MaterialRow {
  line: number;
  kind: MaterialKind;
  name: string;
  supplier: string | null;
  article: string | null;
  thickness: number;
  sheetLength: number | null;
  sheetWidth: number | null;
  /** ₸ per sheet, or null. */
  price: number | null;
  grain: boolean;
}

export interface ParsedMaterials {
  rows: MaterialRow[];
  errors: string[];
}

const KIND_WORDS: Record<string, MaterialKind> = {
  лдсп: "chipboard",
  дсп: "chipboard",
  мдф: "mdf",
  хдф: "hdf",
  двп: "hdf",
  фанера: "plywood",
  столешница: "worktop",
  другое: "other",
};

const COLUMNS = {
  kind: ["тип", "вид"],
  name: ["название", "наименование"],
  supplier: ["производитель", "поставщик", "бренд"],
  article: ["артикул", "арт", "арт."],
  length: ["длина", "длина, мм", "длинамм"],
  width: ["ширина", "ширина, мм", "ширинамм"],
  thickness: ["толщина", "толщина, мм", "толщинамм"],
  price: ["цена", "цена за лист", "цена, ₸", "ценазалист"],
  grain: ["текстура", "направление текстуры"],
} as const;
type Column = keyof typeof COLUMNS;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Splits one line; quotes ("a;b") keep separators inside a cell. */
function cells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === sep && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Whole number from "20 600", "20 600 ₸", "2800"; null for empty; NaN if not a whole number. */
function whole(text: string): number | null {
  const t = text.replace(/[\s ₸тг.]/gi, "").replace(/мм$/i, "");
  if (t === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isInteger(n) ? n : NaN;
}

export function parseMaterialTable(text: string): ParsedMaterials {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length === 0) return { rows: [], errors: ["Таблица пустая"] };
  const head = lines[0]!;
  const sep = head.includes("\t") ? "\t" : head.includes(";") ? ";" : ",";
  const header = cells(head, sep).map(norm);
  const index = {} as Record<Column, number>;
  for (const col of Object.keys(COLUMNS) as Column[]) {
    index[col] = header.findIndex((h) => (COLUMNS[col] as readonly string[]).includes(h) || (COLUMNS[col] as readonly string[]).includes(h.replace(/\s/g, "")));
  }
  const missing = (["kind", "name", "thickness"] as const).filter((c) => index[c] < 0);
  if (missing.length > 0) {
    const names = { kind: "Тип", name: "Название", thickness: "Толщина" };
    return { rows: [], errors: [`В первой строке нет столбцов: ${missing.map((c) => names[c]).join(", ")}`] };
  }

  const rows: MaterialRow[] = [];
  const errors: string[] = [];
  lines.slice(1).forEach((raw, i) => {
    const line = i + 2;
    const c = cells(raw, sep);
    const get = (col: Column) => (index[col] >= 0 ? (c[index[col]] ?? "") : "");
    const problems: string[] = [];
    const kind = KIND_WORDS[norm(get("kind"))];
    if (!kind) problems.push(`тип «${get("kind")}» — нужен ЛДСП, МДФ, ХДФ, Фанера, Столешница или Другое`);
    const name = get("name");
    if (!name) problems.push("нет названия");
    else if (name.length > 120) problems.push("название длиннее 120 символов");
    const thickness = whole(get("thickness"));
    if (thickness === null || Number.isNaN(thickness) || thickness < 1 || thickness > 200) problems.push("толщина — целое число мм от 1 до 200");
    const sheetLength = whole(get("length"));
    const sheetWidth = whole(get("width"));
    for (const [v, label] of [
      [sheetLength, "длина"],
      [sheetWidth, "ширина"],
    ] as const) {
      if (v !== null && (Number.isNaN(v) || v < 1 || v > 10_000)) problems.push(`${label} листа — целое число мм от 1 до 10 000`);
    }
    if ((sheetLength === null) !== (sheetWidth === null)) problems.push("укажите и длину, и ширину листа (или ни то, ни другое)");
    const price = whole(get("price"));
    if (price !== null && (Number.isNaN(price) || price < 0 || price > 1_000_000_000)) problems.push("цена — целое число тенге");
    const g = norm(get("grain"));
    if (g && !["да", "нет", "есть", "1", "0"].includes(g)) problems.push("текстура — да или нет");
    if (problems.length > 0) {
      errors.push(`Строка ${line}: ${problems.join("; ")}`);
      return;
    }
    rows.push({
      line,
      kind: kind!,
      name,
      supplier: get("supplier") || null,
      article: get("article") || null,
      thickness: thickness!,
      sheetLength,
      sheetWidth,
      price,
      grain: g === "да" || g === "есть" || g === "1",
    });
  });
  if (rows.length === 0 && errors.length === 0) errors.push("В таблице нет строк с материалами");
  return { rows, errors };
}
