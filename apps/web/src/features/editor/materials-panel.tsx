"use client";

import { calculateProject, checkSettings, cuttingPlan, projectQuantities, type Catalogue } from "@makam/calculation-engine";
import type { ProjectDocument } from "@makam/domain";
import { calculatePrice } from "@makam/pricing";
import Link from "next/link";
import { useDeferredValue } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { PriceListRecord } from "@/lib/prices";
import { cutListText, materialsText, wastePercent } from "@/lib/order-lists";
import { Section } from "./fields";
import type { EditorStore } from "./store";

/** Catalogue, production settings and active price list of the company: the calculation's input. */
export interface ProductionData {
  catalogue: Catalogue;
  settings: unknown;
  priceList: PriceListRecord | null;
}

const fmt = (n: number) => n.toLocaleString("ru-RU");
const num = (n: number) => String(n).replace(".", ",");

/**
 * Live materials of the design: the same calculation, cutting and price as the
 * «Расчёт» page, recomputed while the user edits (on the unsaved design).
 */
export function MaterialsPanel({
  store,
  projectName,
  data,
  onMessage,
}: {
  store: EditorStore;
  projectName: string;
  data: ProductionData;
  onMessage: (m: string) => void;
}) {
  // The cutting heuristic runs on every change: let typing and dragging stay responsive.
  const doc = useDeferredValue(useStore(store, (s) => s.doc));
  return <MaterialsContent doc={doc} projectName={projectName} data={data} onMessage={onMessage} />;
}

function MaterialsContent({
  doc,
  projectName,
  data,
  onMessage,
}: {
  doc: ProjectDocument;
  projectName: string;
  data: ProductionData;
  onMessage: (m: string) => void;
}) {
  const result = calculateProject(doc, data.settings, data.catalogue);
  if (!result.ok) {
    return (
      <Section title="Материалы">
        <div data-testid="materials-unavailable" className="grid gap-2 text-sm">
          <p>Расчёт недоступен: не заполнены параметры производства.</p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {result.missing.slice(0, 4).map((m) => (
              <li key={m}>{m}</li>
            ))}
            {result.missing.length > 4 && <li>и ещё {result.missing.length - 4}</li>}
          </ul>
          <Link href="/production" className="text-sm underline">
            Параметры производства
          </Link>
        </div>
      </Section>
    );
  }

  const { calculation } = result;
  const settings = checkSettings(data.settings, data.catalogue).settings!;
  const plan = cuttingPlan(calculation, data.catalogue, settings);
  const price = data.priceList ? calculatePrice(projectQuantities(calculation, plan), data.priceList.prices) : null;
  const { summary } = calculation;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      onMessage(`${what} скопирован`);
    } catch {
      onMessage("Браузер не дал доступ к буферу обмена");
    }
  }

  return (
    <>
      <Section title="Материалы">
        {summary.materials.length === 0 ? (
          <p className="text-sm text-muted-foreground">Добавьте шкафы — здесь появится расход материалов.</p>
        ) : (
          <ul className="grid gap-1.5 text-sm" data-testid="materials-sheets">
            {summary.materials.map((m) => {
              const cutting = plan.find((p) => p.materialId === m.materialId);
              const r = cutting?.result;
              const sheets = r && r.unplaced.length === 0 && r.sheets.length > 0 ? r.sheets.length : null;
              const waste = cutting ? wastePercent(cutting) : null;
              return (
                <li key={m.materialId} className="flex items-baseline gap-2">
                  <span className="min-w-8 text-right font-semibold tabular-nums">{sheets ?? "—"}</span>
                  <span className="min-w-0 flex-1">
                    {m.name}
                    <span className="block text-xs text-muted-foreground">
                      {sheets !== null && cutting?.sheet
                        ? `лист ${cutting.sheet.length}×${cutting.sheet.width}, отход ${waste}%`
                        : `${num(m.area)} м² деталей, ${cutting?.reason ?? "не все детали помещаются на лист"}`}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {summary.edges.length > 0 && (
          <ul className="grid gap-1 text-sm">
            {summary.edges.map((e) => (
              <li key={e.edgeBandId} className="flex gap-2">
                <span className="min-w-0 flex-1 truncate">Кромка {e.name}</span>
                <span className="tabular-nums">{num(e.length)} м</span>
              </li>
            ))}
          </ul>
        )}
        {summary.hardware.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Фурнитура: {summary.hardware.length} поз.</summary>
            <ul className="mt-1 grid gap-1">
              {summary.hardware.map((h) => (
                <li key={`${h.hardwareId}:${h.variant ?? ""}`} className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate">{h.name}</span>
                  <span className="tabular-nums">
                    {num(h.quantity)} {h.unit}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {calculation.problems.length > 0 && (
          <p className="text-xs text-warning">Не рассчитано: {calculation.problems.length} — подробности на странице «Расчёт».</p>
        )}
        {summary.materials.length > 0 && (
          <div className="grid gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void copy(materialsText(projectName, calculation, plan), "Список материалов")}>
              Скопировать список материалов
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void copy(cutListText(calculation, data.catalogue, settings.cutting?.subtractEdgeThickness ?? false), "Список деталей")
              }
            >
              Скопировать детали для распила
            </Button>
          </div>
        )}
      </Section>
      <Section title="Цена">
        {!price ? (
          <p className="text-sm text-muted-foreground">
            Нет активного прайса.{" "}
            <Link href="/production/prices" className="underline">
              Заполнить прайс
            </Link>
          </p>
        ) : (
          <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-sm" data-testid="materials-price">
            <dt>Материалы</dt>
            <dd className="text-right tabular-nums">{fmt(price.materials)} ₸</dd>
            {price.price !== null && (
              <>
                <dt className="text-muted-foreground">Работы, услуги, доставка</dt>
                <dd className="text-right text-muted-foreground tabular-nums">{fmt(price.work!)} ₸</dd>
                <dt className="font-semibold">Цена (× {num(price.coefficient!)})</dt>
                <dd className="text-right font-semibold tabular-nums" data-testid="editor-price">
                  {fmt(price.price)} ₸
                </dd>
              </>
            )}
            {price.price === null && <dd className="col-span-2 text-xs text-destructive">Коэффициент не задан в прайсе</dd>}
            {price.missing.length > 0 && (
              <dd className="col-span-2 text-xs text-destructive">Нет цены: {price.missing.join(", ")} — итог неполный</dd>
            )}
          </dl>
        )}
      </Section>
    </>
  );
}
