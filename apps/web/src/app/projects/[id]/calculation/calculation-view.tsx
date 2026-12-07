"use client";

import { calculateProject, checkSettings, cuttingPlan, projectQuantities, type Catalogue, type PartLine } from "@makam/calculation-engine";
import { toCsv, toXlsx } from "@makam/export";
import { calculatePrice } from "@makam/pricing";
import { newId, type CalculationAdjustments, type PartOverride, type ProjectDocument } from "@makam/domain";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { calculationTables, download, fileName } from "@/lib/export-tables";
import type { PriceListRecord } from "@/lib/prices";
import { cn } from "@/lib/utils";
import { CostSection, CuttingSection } from "./cutting-and-cost";

interface ProjectProps {
  id: string;
  name: string;
  updatedAt: string;
  document: ProjectDocument;
}

const SIDE_LABELS = { length1: "Д1", length2: "Д2", width1: "Ш1", width2: "Ш2" } as const;

function edgeText(p: PartLine, catalogue: Catalogue): string {
  const byBand = new Map<string, string[]>();
  for (const side of Object.keys(SIDE_LABELS) as (keyof typeof SIDE_LABELS)[]) {
    const id = p.edges[side];
    if (id) byBand.set(id, [...(byBand.get(id) ?? []), SIDE_LABELS[side]]);
  }
  return [...byBand].map(([id, sides]) => `${catalogue.edgeBands.find((e) => e.id === id)?.name ?? id}: ${sides.join(" ")}`).join("; ");
}

function Block({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="mt-6 rounded-lg border bg-card p-4" data-testid={testId}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** A number cell that commits on Enter or blur; empty or invalid input is ignored. */
function NumberCell({ value, onCommit, label, min = 1 }: { value: number; onCommit: (v: number) => void; label: string; min?: number }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const v = Number(text);
    if (Number.isInteger(v) && v >= min && v <= 10_000 && v !== value) onCommit(v);
    setText(null);
  };
  return (
    <input
      aria-label={label}
      className="h-7 w-20 rounded border bg-background px-1.5 text-right tabular-nums print:border-0"
      inputMode="numeric"
      value={text ?? String(value)}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setText(null);
      }}
    />
  );
}

export function CalculationView({
  project,
  catalogue,
  settings,
  priceList,
  canCorrect,
}: {
  project: ProjectProps;
  catalogue: Catalogue;
  settings: unknown;
  priceList: PriceListRecord | null;
  /** Technologist or owner: may save corrections. Others can try them here, but not save. */
  canCorrect: boolean;
}) {
  const [doc, setDoc] = useState(project.document);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState(project.updatedAt);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [extra, setExtra] = useState({ name: "", materialId: catalogue.materials[0]?.id ?? "", length: "", width: "", quantity: "1" });
  const [extraHw, setExtraHw] = useState({ hardwareId: catalogue.hardware[0]?.id ?? "", quantity: "1" });

  const result = calculateProject(doc, settings, catalogue);

  const change = (fn: (a: CalculationAdjustments) => CalculationAdjustments) => {
    setDoc((d) => ({ ...d, calculation: fn(d.calculation) }));
    setDirty(true);
    setStatus(null);
  };
  const override = (key: string, patch: PartOverride) =>
    change((a) => ({ ...a, overrides: { ...a.overrides, [key]: { ...a.overrides[key], ...patch } } }));
  const reset = (key: string) =>
    change((a) => {
      const overrides = { ...a.overrides };
      delete overrides[key];
      return { ...a, overrides };
    });

  async function save() {
    setStatus({ ok: true, text: "Сохранение…" });
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ document: doc, baseUpdatedAt }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus({ ok: false, text: body.error ?? `Ошибка ${res.status}` });
        return;
      }
      setBaseUpdatedAt(body.project.updatedAt);
      setDirty(false);
      setStatus({ ok: true, text: "Сохранено" });
    } catch {
      setStatus({ ok: false, text: "Нет связи с сервером" });
    }
  }

  function addExtraPart() {
    const length = Number(extra.length);
    const width = Number(extra.width);
    const quantity = Number(extra.quantity);
    if (!extra.name.trim() || !extra.materialId || ![length, width, quantity].every((v) => Number.isInteger(v) && v > 0)) {
      setStatus({ ok: false, text: "Деталь: название, материал и целые размеры больше 0" });
      return;
    }
    change((a) => ({
      ...a,
      extraParts: [...a.extraParts, { id: newId(), name: extra.name.trim(), materialId: extra.materialId, length, width, quantity }],
    }));
    setExtra({ ...extra, name: "", length: "", width: "", quantity: "1" });
  }

  function addExtraHardware() {
    const quantity = Number(extraHw.quantity);
    if (!extraHw.hardwareId || !Number.isInteger(quantity) || quantity < 1) {
      setStatus({ ok: false, text: "Фурнитура: выберите позицию и целое количество" });
      return;
    }
    change((a) => ({ ...a, extraHardware: [...a.extraHardware, { id: newId(), hardwareId: extraHw.hardwareId, quantity }] }));
  }

  const header = (
    <div className="mt-3 flex flex-wrap items-center gap-3 print:hidden">
      <h1 className="text-2xl font-semibold tracking-tight">Расчёт: {project.name}</h1>
      {result.ok && (
        <div className="ml-auto flex items-center gap-3">
          {status && (
            <span className={cn("text-sm", status.ok ? "text-muted-foreground" : "text-destructive")} data-testid="calculation-status">
              {status.text}
            </span>
          )}
          {canCorrect ? (
            <Button onClick={() => void save()} disabled={!dirty} data-testid="save-calculation">
              Сохранить корректировки
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground" data-testid="corrections-read-only">
              Корректировки сохраняет технолог или владелец
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (!result.ok) {
    return (
      <>
        {header}
        <Block title="Расчёт недоступен" testId="calculation-unavailable">
          <ul className="list-disc pl-5 text-sm">
            {result.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <Link href="/production" className="mt-3 inline-block text-sm underline">
            Заполнить параметры производства
          </Link>
        </Block>
      </>
    );
  }

  const { parts, hardware, problems, summary } = result.calculation;
  const valid = checkSettings(settings, catalogue).settings!;
  const plan = cuttingPlan(result.calculation, catalogue, valid);
  const price = priceList ? calculatePrice(projectQuantities(result.calculation, plan), priceList.prices) : null;
  const tables = () => calculationTables(result.calculation, catalogue, plan, valid.cutting?.subtractEdgeThickness ?? null, price);
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return (
    <>
      {header}
      <h1 className="mt-3 hidden text-xl font-semibold print:block">Расчёт: {project.name}</h1>
      <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden" data-testid="export">
        <span className="text-sm text-muted-foreground">Экспорт{dirty ? " (с несохранёнными корректировками)" : ""}:</span>
        <Button size="sm" variant="outline" data-testid="export-xlsx" onClick={() => download(toXlsx(tables()), fileName(project.name, "xlsx"), XLSX)}>
          Excel
        </Button>
        <Button
          size="sm"
          variant="outline"
          title="Список деталей; разделитель «;»"
          data-testid="export-csv"
          onClick={() => download(toCsv(tables()[0]!), fileName(`${project.name} — детали`, "csv"), "text/csv;charset=utf-8")}
        >
          CSV (детали)
        </Button>
        <Button size="sm" variant="outline" title="Печать страницы; в окне печати можно выбрать «Сохранить как PDF»" onClick={() => window.print()}>
          PDF / печать
        </Button>
      </div>
      <p className="mt-2 text-sm text-muted-foreground print:hidden">
        Детали посчитаны по параметрам производства (страница «Производство») и формулам из docs/CALCULATION.md.
        Размеры — готовые (с кромкой); припуски на раскрой учитываются на этапе раскроя. Исправленные технологом строки
        отмечены.
      </p>

      {problems.length > 0 && (
        <Block title={`Замечания (${problems.length})`} testId="calculation-problems">
          <ul className="grid gap-1 text-sm">
            {problems.map((p, i) => (
              <li key={i}>
                <span className="font-medium">{p.cabinet}:</span> {p.message}
              </li>
            ))}
          </ul>
        </Block>
      )}

      <div className="grid gap-x-6 lg:grid-cols-3">
        <Block title="Материалы" testId="summary-materials">
          <table className="w-full text-sm">
            <tbody>
              {summary.materials.map((m) => (
                <tr key={m.materialId} className="border-t first:border-0">
                  <td className="py-1">
                    {m.name} <span className="text-muted-foreground">({m.thickness} мм)</span>
                  </td>
                  <td className="py-1 text-right tabular-nums">{m.area.toFixed(3).replace(".", ",")} м²</td>
                  <td className="py-1 pl-2 text-right text-muted-foreground tabular-nums">{m.parts} дет.</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
        <Block title="Кромка" testId="summary-edges">
          {summary.edges.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {summary.edges.map((e) => (
                  <tr key={e.edgeBandId} className="border-t first:border-0">
                    <td className="py-1">{e.name}</td>
                    <td className="py-1 text-right tabular-nums">{e.length.toFixed(2).replace(".", ",")} м</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Block>
        <Block title="Фурнитура" testId="summary-hardware">
          <table className="w-full text-sm">
            <tbody>
              {summary.hardware.map((h) => (
                <tr key={h.name} className="border-t first:border-0">
                  <td className="py-1">{h.name}</td>
                  <td className="py-1 text-right tabular-nums">
                    {h.quantity} {h.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
      </div>

      <Block title={`Детали (${parts.length} строк)`} testId="parts">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-2 font-normal">Шкаф</th>
                <th className="py-1 pr-2 font-normal">Деталь</th>
                <th className="py-1 pr-2 font-normal">Материал</th>
                <th className="py-1 pr-2 text-right font-normal">Длина</th>
                <th className="py-1 pr-2 text-right font-normal">Ширина</th>
                <th className="py-1 pr-2 text-right font-normal">Кол-во</th>
                <th className="py-1 pr-2 font-normal">Кромка</th>
                <th className="py-1 font-normal" />
              </tr>
            </thead>
            <tbody>
              {parts.map((p) => {
                const isExtra = p.key.startsWith("extra:");
                return (
                  <tr
                    key={p.key}
                    className={cn("border-t align-middle", p.excluded && "text-muted-foreground line-through", p.corrected && "bg-amber-50")}
                    data-testid={`part-${p.key}`}
                  >
                    <td className="py-1 pr-2 whitespace-nowrap">{p.cabinet}</td>
                    <td className="py-1 pr-2">
                      {p.name}
                      {p.corrected && !isExtra && (
                        <span className="ml-1 text-xs text-amber-700" title={`Расчёт: ${p.calculated?.length} × ${p.calculated?.width} × ${p.calculated?.quantity}`}>
                          (исправлено)
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-2">{p.materialName}</td>
                    {isExtra ? (
                      <>
                        <td className="py-1 pr-2 text-right tabular-nums">{p.length}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{p.width}</td>
                        <td className="py-1 pr-2 text-right tabular-nums">{p.quantity}</td>
                      </>
                    ) : (
                      <>
                        <td className="py-1 pr-2 text-right">
                          <NumberCell label="Длина" value={p.length} onCommit={(length) => override(p.key, { length })} />
                        </td>
                        <td className="py-1 pr-2 text-right">
                          <NumberCell label="Ширина" value={p.width} onCommit={(width) => override(p.key, { width })} />
                        </td>
                        <td className="py-1 pr-2 text-right">
                          <NumberCell label="Количество" min={0} value={p.quantity} onCommit={(quantity) => override(p.key, { quantity })} />
                        </td>
                      </>
                    )}
                    <td className="py-1 pr-2 text-xs text-muted-foreground">{edgeText(p, catalogue)}</td>
                    <td className="py-1 text-right text-xs whitespace-nowrap print:hidden">
                      {isExtra ? (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => change((a) => ({ ...a, extraParts: a.extraParts.filter((e) => `extra:${e.id}` !== p.key) }))}
                        >
                          Убрать
                        </button>
                      ) : (
                        <>
                          <button type="button" className="underline" onClick={() => override(p.key, { excluded: !p.excluded })}>
                            {p.excluded ? "Вернуть" : "Исключить"}
                          </button>
                          {p.corrected && (
                            <button type="button" className="ml-2 underline" onClick={() => reset(p.key)}>
                              Как в расчёте
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid grid-cols-2 items-end gap-2 sm:grid-cols-7 print:hidden" data-testid="add-extra-part">
          <div className="col-span-2 grid gap-1">
            <label htmlFor="extra-name" className="text-xs text-muted-foreground">
              Добавить деталь
            </label>
            <Input id="extra-name" placeholder="Название" value={extra.name} onChange={(e) => setExtra({ ...extra, name: e.target.value })} />
          </div>
          <select
            aria-label="Материал детали"
            className="col-span-2 h-9 rounded-md border bg-card px-2 text-sm"
            value={extra.materialId}
            onChange={(e) => setExtra({ ...extra, materialId: e.target.value })}
          >
            {catalogue.materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <Input aria-label="Длина детали" placeholder="Длина" inputMode="numeric" value={extra.length} onChange={(e) => setExtra({ ...extra, length: e.target.value })} />
          <Input aria-label="Ширина детали" placeholder="Ширина" inputMode="numeric" value={extra.width} onChange={(e) => setExtra({ ...extra, width: e.target.value })} />
          <div className="flex gap-2">
            <Input aria-label="Количество деталей" inputMode="numeric" value={extra.quantity} onChange={(e) => setExtra({ ...extra, quantity: e.target.value })} />
            <Button type="button" variant="outline" onClick={addExtraPart}>
              +
            </Button>
          </div>
        </div>
      </Block>

      <Block title="Фурнитура по шкафам" testId="hardware">
        <table className="w-full text-sm">
          <tbody>
            {hardware.map((h) => (
              <tr key={h.key} className="border-t first:border-0">
                <td className="py-1 pr-2">{h.cabinet}</td>
                <td className="py-1 pr-2">{h.name}</td>
                <td className="py-1 pr-2 text-right">
                  {h.extra ? (
                    <span className="tabular-nums">{h.quantity}</span>
                  ) : (
                    <NumberCell label="Количество фурнитуры" min={0} value={h.quantity} onCommit={(quantity) => override(h.key, { quantity })} />
                  )}{" "}
                  {h.unit}
                </td>
                <td className="py-1 text-right text-xs print:hidden">
                  {h.extra ? (
                    <button
                      type="button"
                      className="underline"
                      onClick={() => change((a) => ({ ...a, extraHardware: a.extraHardware.filter((e) => `extra:${e.id}` !== h.key) }))}
                    >
                      Убрать
                    </button>
                  ) : (
                    doc.calculation.overrides[h.key] && (
                      <button type="button" className="underline" onClick={() => reset(h.key)}>
                        Как в расчёте
                      </button>
                    )
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 flex flex-wrap items-end gap-2 print:hidden">
          <select
            aria-label="Фурнитура"
            className="h-9 rounded-md border bg-card px-2 text-sm"
            value={extraHw.hardwareId}
            onChange={(e) => setExtraHw({ ...extraHw, hardwareId: e.target.value })}
          >
            {catalogue.hardware.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
          <Input
            aria-label="Количество добавляемой фурнитуры"
            className="w-24"
            inputMode="numeric"
            value={extraHw.quantity}
            onChange={(e) => setExtraHw({ ...extraHw, quantity: e.target.value })}
          />
          <Button type="button" variant="outline" onClick={addExtraHardware}>
            Добавить фурнитуру
          </Button>
        </div>
      </Block>
      <CuttingSection plan={plan} />
      <CostSection price={price} priceListName={priceList?.name ?? null} />
    </>
  );
}
