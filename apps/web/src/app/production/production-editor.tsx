"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PRODUCTION_DETAILS } from "@/lib/features";
import { MaterialImport } from "./material-import";

/**
 * Catalogues (materials, edge bands, hardware) and production settings.
 * Plain forms over the API; every value is typed in by the user.
 */

export type Entry = Record<string, unknown> & { id: string; name: string; archived: boolean };
type CatalogueName = "materials" | "edge-bands" | "hardware";

const MATERIAL_KINDS = [
  ["chipboard", "ЛДСП"],
  ["mdf", "МДФ"],
  ["hdf", "ХДФ"],
  ["plywood", "Фанера"],
  ["worktop", "Столешница"],
  ["other", "Другое"],
] as const;
const HARDWARE_KINDS = [
  ["hinge", "Петли"],
  ["slide", "Направляющие"],
  ["leg", "Опоры"],
  ["handle", "Ручки"],
  ["shelf-support", "Полкодержатели"],
  ["lift", "Подъёмные механизмы"],
  ["other", "Другое"],
] as const;

interface Field {
  key: string;
  label: string;
  type: "text" | "int" | "tenths" | "select" | "bool";
  options?: readonly (readonly [string, string])[];
  optional?: boolean;
  placeholder?: string;
}

const FIELDS: Record<CatalogueName, Field[]> = {
  materials: [
    { key: "name", label: "Название", type: "text" },
    { key: "kind", label: "Вид", type: "select", options: MATERIAL_KINDS },
    { key: "thickness", label: "Толщина, мм", type: "int" },
    { key: "sheetLength", label: "Лист: длина, мм", type: "int", optional: true },
    { key: "sheetWidth", label: "Лист: ширина, мм", type: "int", optional: true },
    { key: "grain", label: "Текстура (не поворачивать)", type: "bool" },
    { key: "supplier", label: "Производитель", type: "text", optional: true },
    { key: "article", label: "Артикул", type: "text", optional: true },
  ],
  "edge-bands": [
    { key: "name", label: "Название", type: "text" },
    { key: "thicknessTenthMm", label: "Толщина, мм", type: "tenths", placeholder: "например 0,4 или 2" },
    { key: "width", label: "Ширина, мм", type: "int", placeholder: "например 22" },
  ],
  hardware: [
    { key: "name", label: "Название", type: "text" },
    { key: "kind", label: "Вид", type: "select", options: HARDWARE_KINDS },
    { key: "unit", label: "Единица", type: "text" },
  ],
};

const TITLES: Record<CatalogueName, string> = { materials: "Материалы", "edge-bands": "Кромка", hardware: "Фурнитура" };

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Ошибка ${res.status}`);
  return json;
}

function display(f: Field, v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (f.type === "tenths") return String(Number(v) / 10).replace(".", ",");
  if (f.type === "bool") return v ? "да" : "нет";
  if (f.type === "select") return f.options?.find(([k]) => k === v)?.[1] ?? String(v);
  return String(v);
}

function Section({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="mt-8 rounded-lg border bg-card p-4 sm:p-6" data-testid={testId}>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function CatalogueSection({ name, entries, onChange }: { name: CatalogueName; entries: Entry[]; onChange: () => void }) {
  const fields = FIELDS[name];
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function add() {
    const body: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = (draft[f.key] ?? (f.type === "select" ? f.options![0]![0] : "")).trim();
      if (f.type === "bool") body[f.key] = raw === "true";
      else if (f.type === "text" && f.optional && raw === "") body[f.key] = null;
      else if (f.type === "text" || f.type === "select") body[f.key] = raw;
      else if (raw === "" && f.optional) body[f.key] = null;
      else {
        const n = Number(raw.replace(",", "."));
        if (raw === "" || !Number.isFinite(n)) return setError(`${f.label}: введите число`);
        if (f.type === "tenths" && (n < 0.1 || n > 10 || Math.round(n * 10) !== n * 10)) {
          return setError(`${f.label}: толщина кромки — от 0,1 до 10 мм, с одним знаком после запятой (например 0,4 или 2)`);
        }
        body[f.key] = f.type === "tenths" ? Math.round(n * 10) : n;
      }
    }
    try {
      await api(`/api/catalog/${name}`, "POST", body);
      setDraft({});
      setError(null);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function archive(entry: Entry) {
    try {
      await api(`/api/catalog/${name}/${entry.id}`, "PATCH", { archived: !entry.archived });
      onChange();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Section title={TITLES[name]} testId={`catalogue-${name}`}>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">Пока пусто.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                {fields.map((f) => (
                  <th key={f.key} className="py-1 pr-3 font-normal">
                    {f.label}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className={cn("border-t", e.archived && "text-muted-foreground line-through")}>
                  {fields.map((f) => (
                    <td key={f.key} className="py-1.5 pr-3 tabular-nums">
                      {display(f, e[f.key])}
                    </td>
                  ))}
                  <td className="py-1.5 text-right">
                    <button type="button" className="text-xs underline" onClick={() => archive(e)}>
                      {e.archived ? "Вернуть" : "В архив"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 items-end gap-2 sm:grid-cols-6">
        {fields.map((f) => {
          const id = `${name}-${f.key}`;
          return (
            <div key={f.key} className={cn("grid gap-1", f.key === "name" && "col-span-2")}>
              <label htmlFor={id} className="text-xs text-muted-foreground">
                {f.label}
              </label>
              {f.type === "bool" ? (
                <input
                  id={id}
                  type="checkbox"
                  className="size-5"
                  checked={draft[f.key] === "true"}
                  onChange={(e) => setDraft({ ...draft, [f.key]: String(e.target.checked) })}
                />
              ) : f.type === "select" ? (
                <select
                  id={id}
                  className="h-9 rounded-md border bg-card px-2 text-sm"
                  value={draft[f.key] ?? f.options![0]![0]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                >
                  {f.options!.map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id={id}
                  inputMode={f.type === "text" ? undefined : "decimal"}
                  placeholder={f.placeholder}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              )}
            </div>
          );
        })}
        <Button type="button" onClick={add} data-testid={`add-${name}`}>
          Добавить
        </Button>
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </Section>
  );
}

// ---- production settings ---------------------------------------------------

type Settings = {
  materials: Record<string, string>;
  edges: Record<string, string | null>;
  hardware: Record<string, string | null>;
  assembly: string;
  baseTop: { kind: string; railWidth: number };
  back: { mode: string; inset: number; grooveDepth: number; grooveClearance: number };
  frontGap: number;
  shelf: { depthSetback: number; widthClearance: number; supportsPerShelf: number };
  hinges: { upToHeight: number; count: number }[];
  drawer: { slideLengths: number[]; rearClearance: number; sideClearance: number; heightReduction: number };
  legs: { count: number; wideFrom: number; wideCount: number };
  plinth: { floorClearance: number };
  edgeAllowance: number;
  cutting?: { kerf: number; trim: number; subtractEdgeThickness: boolean };
};

/** Form values are kept as text keyed by dotted path, and converted on save. */
type Form = Record<string, string>;

const MATERIAL_ROLES: [string, string][] = [
  ["carcass", "Корпус (боковины, дно, крыша, царги, полки)"],
  ["back", "Задняя стенка"],
  ["front", "Фасады"],
  ["drawerBox", "Короб ящика"],
  ["drawerBottom", "Дно ящика"],
  ["worktop", "Столешница"],
  ["plinth", "Цоколь"],
];
const EDGE_ROLES: [string, string, boolean][] = [
  ["visible", "Видимые торцы (передние кромки корпуса и полок, верх ящиков)", false],
  ["hidden", "Невидимые торцы корпуса", true],
  ["front", "Фасады (все 4 торца)", true],
];
const HARDWARE_ROLES: [string, string, boolean][] = [
  ["hinge", "Петля", false],
  ["slide", "Направляющие ящика (комплект)", false],
  ["leg", "Опора", false],
  ["shelfSupport", "Полкодержатель", false],
  ["handle", "Ручка", true],
  ["lift", "Подъёмный механизм", false],
];
const NUMBERS: [string, string][] = [
  ["baseTop.railWidth", "Ширина царги"],
  ["back.inset", "Накладная задняя стенка: отступ от краёв"],
  ["back.grooveDepth", "Паз: глубина"],
  ["back.grooveClearance", "Паз: суммарный зазор"],
  ["frontGap", "Зазор фасада (на каждый фасад по ширине и высоте)"],
  ["shelf.depthSetback", "Полка: меньше глубины боковины на"],
  ["shelf.widthClearance", "Полка: меньше внутренней ширины на"],
  ["shelf.supportsPerShelf", "Полкодержателей на полку, шт"],
  ["drawer.rearClearance", "Ящик: зазор за направляющей"],
  ["drawer.sideClearance", "Ящик: внутр. ширина − ширина короба"],
  ["drawer.heightReduction", "Ящик: высота фасада − высота короба"],
  ["legs.count", "Опор на шкаф, шт"],
  ["legs.wideFrom", "Широкий шкаф: от ширины"],
  ["legs.wideCount", "Опор на широкий шкаф, шт"],
  ["plinth.floorClearance", "Цоколь: зазор до пола"],
  ["edgeAllowance", "Запас кромки на торец"],
];

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

function toForm(s: unknown): Form {
  const f: Form = {};
  for (const [role] of MATERIAL_ROLES) f[`materials.${role}`] = String(get(s, `materials.${role}`) ?? "");
  for (const [role] of EDGE_ROLES) f[`edges.${role}`] = String(get(s, `edges.${role}`) ?? "");
  for (const [role] of HARDWARE_ROLES) f[`hardware.${role}`] = String(get(s, `hardware.${role}`) ?? "");
  f.assembly = String(get(s, "assembly") ?? "between-sides");
  f["baseTop.kind"] = String(get(s, "baseTop.kind") ?? "rails");
  f["back.mode"] = String(get(s, "back.mode") ?? "overlay");
  for (const [path] of NUMBERS) {
    const v = get(s, path);
    f[path] = v === undefined ? "" : String(v);
  }
  const hinges = get(s, "hinges");
  f.hinges = Array.isArray(hinges) ? hinges.map((h) => `${h.upToHeight}:${h.count}`).join(", ") : "";
  f["cutting.kerf"] = String(get(s, "cutting.kerf") ?? "");
  f["cutting.trim"] = String(get(s, "cutting.trim") ?? "");
  f["cutting.subtractEdgeThickness"] = String(get(s, "cutting.subtractEdgeThickness") ?? false);
  const slides = get(s, "drawer.slideLengths");
  f["drawer.slideLengths"] = Array.isArray(slides) ? slides.join(", ") : "";
  return f;
}

function fromForm(f: Form): { settings?: Settings; error?: string } {
  const out: Record<string, unknown> = {};
  const set = (path: string, value: unknown) => {
    const keys = path.split(".");
    let o = out;
    for (const k of keys.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[keys.at(-1)!] = value;
  };
  for (const [role, label] of MATERIAL_ROLES) {
    if (!f[`materials.${role}`]) return { error: `Материал: ${label} — не выбран` };
    set(`materials.${role}`, f[`materials.${role}`]);
  }
  for (const [role, label, optional] of EDGE_ROLES) {
    const v = f[`edges.${role}`] || null;
    if (!v && !optional) return { error: `Кромка: ${label} — не выбрана` };
    set(`edges.${role}`, v);
  }
  for (const [role, label, optional] of HARDWARE_ROLES) {
    const v = f[`hardware.${role}`] || null;
    if (!v && !optional) return { error: `Фурнитура: ${label} — не выбрана` };
    set(`hardware.${role}`, v);
  }
  set("assembly", f.assembly);
  set("baseTop.kind", f["baseTop.kind"]);
  set("back.mode", f["back.mode"]);
  for (const [path, label] of NUMBERS) {
    const raw = (f[path] ?? "").trim();
    const n = Number(raw);
    if (raw === "" || !Number.isInteger(n) || n < 0) return { error: `${label}: целое число` };
    set(path, n);
  }
  const hinges = (f.hinges ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.split(":").map((x) => Number(x.trim())));
  if (hinges.length === 0 || hinges.some((h) => h.length !== 2 || !h.every(Number.isInteger))) {
    return { error: "Петли: правила в виде «высота:количество», через запятую, например 900:2, 1600:3" };
  }
  set("hinges", hinges.map(([upToHeight, count]) => ({ upToHeight, count })));
  const slides = (f["drawer.slideLengths"] ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map(Number);
  if (slides.length === 0 || !slides.every((n) => Number.isInteger(n) && n > 0)) {
    return { error: "Длины направляющих: целые числа через запятую" };
  }
  set("drawer.slideLengths", slides);
  // Cutting is optional: both values or none.
  const kerf = (f["cutting.kerf"] ?? "").trim();
  const trim = (f["cutting.trim"] ?? "").trim();
  if (kerf !== "" || trim !== "") {
    const k = Number(kerf);
    const t = Number(trim);
    if (!Number.isInteger(k) || !Number.isInteger(t) || kerf === "" || trim === "" || k < 0 || t < 0) {
      return { error: "Раскрой: пропил и обрезка — целые числа (или оставьте оба пустыми)" };
    }
    set("cutting", { kerf: k, trim: t, subtractEdgeThickness: f["cutting.subtractEdgeThickness"] === "true" });
  }
  return { settings: out as Settings };
}

function Select({
  id,
  label,
  value,
  options,
  onChange,
  emptyLabel,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  emptyLabel: string;
}) {
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select id={id} className="h-9 rounded-md border bg-card px-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function SettingsSection({ catalogues, initial }: { catalogues: Record<CatalogueName, Entry[]>; initial: unknown }) {
  const [form, setForm] = useState<Form>(() => toForm(initial));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    initial ? null : { ok: false, text: "Параметры ещё не заданы: расчёт проектов недоступен, пока они не сохранены." },
  );
  const active = (c: CatalogueName) => catalogues[c].filter((e) => !e.archived);
  const opts = (c: CatalogueName) =>
    active(c).map((e) => ({ value: e.id, label: c === "materials" ? `${e.name} (${e.thickness} мм)` : e.name }));
  const upd = (key: string) => (v: string) => setForm({ ...form, [key]: v });

  async function save() {
    const { settings, error } = fromForm(form);
    if (!settings) return setMessage({ ok: false, text: error! });
    try {
      await api("/api/production-settings", "PUT", settings);
      setMessage({ ok: true, text: "Сохранено" });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  const choice = (key: string, label: string, options: { value: string; label: string }[], empty: string) => (
    <Select key={key} id={`s-${key}`} label={label} value={form[key] ?? ""} options={options} onChange={upd(key)} emptyLabel={empty} />
  );

  return (
    <Section title="Параметры производства" testId="production-settings">
      <p className="mb-4 text-xs text-muted-foreground">
        Все размеры — целые миллиметры. Формулы, по которым из них получаются детали, описаны в документации
        расчёта (docs/CALCULATION.md).
      </p>
      <h3 className="mb-2 text-sm font-semibold">Материалы</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {MATERIAL_ROLES.map(([role, label]) => choice(`materials.${role}`, label, opts("materials"), "— выберите —"))}
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold">Кромка</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {EDGE_ROLES.map(([role, label, optional]) =>
          choice(`edges.${role}`, label, opts("edge-bands"), optional ? "Без кромки" : "— выберите —"),
        )}
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold">Фурнитура</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {HARDWARE_ROLES.map(([role, label, optional]) =>
          choice(`hardware.${role}`, label, opts("hardware"), optional ? "Не входит в заказ" : "— выберите —"),
        )}
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold">Сборка</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        <Select
          id="s-assembly"
          label="Схема корпуса"
          value={form.assembly ?? ""}
          onChange={upd("assembly")}
          emptyLabel="— выберите —"
          options={[
            { value: "between-sides", label: "Дно и крыша между боковинами" },
            { value: "sides-on-bottom", label: "Боковины на дне, крыша на боковинах" },
          ]}
        />
        <Select
          id="s-baseTop"
          label="Верх нижних шкафов"
          value={form["baseTop.kind"] ?? ""}
          onChange={upd("baseTop.kind")}
          emptyLabel="— выберите —"
          options={[
            { value: "rails", label: "Две царги" },
            { value: "full", label: "Сплошная крыша" },
          ]}
        />
        <Select
          id="s-back"
          label="Задняя стенка"
          value={form["back.mode"] ?? ""}
          onChange={upd("back.mode")}
          emptyLabel="— выберите —"
          options={[
            { value: "overlay", label: "Накладная (на гвоздях/скобах)" },
            { value: "groove", label: "В паз" },
          ]}
        />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {NUMBERS.map(([path, label]) => (
          <div key={path} className="grid content-end gap-1">
            <label htmlFor={`s-${path}`} className="text-xs text-muted-foreground">
              {label}
            </label>
            <Input id={`s-${path}`} inputMode="numeric" value={form[path] ?? ""} onChange={(e) => upd(path)(e.target.value)} />
          </div>
        ))}
        <div className="grid content-end gap-1 sm:col-span-2">
          <label htmlFor="s-hinges" className="text-xs text-muted-foreground">
            Петли: «до высоты двери : количество», через запятую
          </label>
          <Input id="s-hinges" placeholder="например 900:2, 1600:3, 2200:4" value={form.hinges ?? ""} onChange={(e) => upd("hinges")(e.target.value)} />
        </div>
        <div className="grid content-end gap-1">
          <label htmlFor="s-slides" className="text-xs text-muted-foreground">
            Длины направляющих, через запятую
          </label>
          <Input id="s-slides" value={form["drawer.slideLengths"] ?? ""} onChange={(e) => upd("drawer.slideLengths")(e.target.value)} />
        </div>
      </div>
      <h3 className="mt-5 mb-2 text-sm font-semibold">Раскрой</h3>
      <div className="grid items-end gap-2 sm:grid-cols-3">
        <div className="grid gap-1">
          <label htmlFor="s-cutting.kerf" className="text-xs text-muted-foreground">
            Пропил (ширина реза)
          </label>
          <Input id="s-cutting.kerf" inputMode="numeric" value={form["cutting.kerf"] ?? ""} onChange={(e) => upd("cutting.kerf")(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="s-cutting.trim" className="text-xs text-muted-foreground">
            Обрезка края листа (с каждой стороны)
          </label>
          <Input id="s-cutting.trim" inputMode="numeric" value={form["cutting.trim"] ?? ""} onChange={(e) => upd("cutting.trim")(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={form["cutting.subtractEdgeThickness"] === "true"}
            onChange={(e) => upd("cutting.subtractEdgeThickness")(String(e.target.checked))}
          />
          Вычитать толщину кромки из размера распила
        </label>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button type="button" onClick={save} data-testid="save-production-settings">
          Сохранить параметры
        </Button>
        {message && (
          <p className={cn("text-sm", message.ok ? "text-green-700" : "text-destructive")} data-testid="production-settings-message">
            {message.text}
          </p>
        )}
      </div>
    </Section>
  );
}

export function ProductionEditor({ initial, initialSettings }: { initial: Record<CatalogueName, Entry[]>; initialSettings: unknown }) {
  const router = useRouter();
  const [catalogues, setCatalogues] = useState(initial);

  async function reload(name: CatalogueName) {
    const { entries } = await api(`/api/catalog/${name}`, "GET");
    setCatalogues((c) => ({ ...c, [name]: entries }));
    router.refresh();
  }

  return (
    <>
      {(PRODUCTION_DETAILS ? (["materials", "edge-bands", "hardware"] as const) : (["materials"] as const)).map((name) => (
        <Fragment key={name}>
          <CatalogueSection name={name} entries={catalogues[name]} onChange={() => void reload(name)} />
          {name === "materials" && <MaterialImport onDone={() => void reload("materials")} />}
        </Fragment>
      ))}
      {PRODUCTION_DETAILS && <SettingsSection catalogues={catalogues} initial={initialSettings} />}
    </>
  );
}
