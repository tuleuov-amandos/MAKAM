"use client";

import { estimateMaterials, type Catalogue } from "@makam/calculation-engine";
import type { ProjectDocument } from "@makam/domain";
import { calculatePrice } from "@makam/pricing";
import Link from "next/link";
import { useDeferredValue } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { PriceListRecord } from "@/lib/prices";
import { estimateText } from "@/lib/order-lists";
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
 * Live materials and price of the design: sheet materials by area (with the
 * waste share) × prices of the active price list × its coefficient,
 * recomputed while the user edits (on the unsaved design).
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
  // Recomputed on every change: let typing and dragging stay responsive.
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
  const list = data.priceList;
  if (!list) {
    return (
      <Section title="Материалы">
        <p className="text-sm text-muted-foreground" data-testid="materials-unavailable">
          Нет активного прайса.{" "}
          <Link href="/production/prices" className="underline">
            Заполнить прайс
          </Link>
        </p>
      </Section>
    );
  }
  const estimate = estimateMaterials(doc, list.prices.estimate, data.catalogue);
  if (!estimate.ok) {
    return (
      <Section title="Материалы">
        <div data-testid="materials-unavailable" className="grid gap-2 text-sm">
          <p>Расчёт недоступен: в прайсе не выбраны материалы для расчёта.</p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {estimate.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <Link href="/production/prices" className="text-sm underline">
            Прайс и материалы
          </Link>
        </div>
      </Section>
    );
  }

  const price = calculatePrice(
    { materials: estimate.lines.map((l) => ({ id: l.materialId, name: l.name, area: l.area, sheets: l.sheets })), edgeBands: [], hardware: [] },
    list.prices,
  );
  const waste = list.prices.estimate.wastePercent!;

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
        {estimate.lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">Добавьте шкафы — здесь появится расход материалов.</p>
        ) : (
          <ul className="grid gap-1.5 text-sm" data-testid="materials-sheets">
            {estimate.lines.map((l) => (
              <li key={l.materialId} className="flex items-baseline gap-2">
                <span className="min-w-8 text-right font-semibold tabular-nums">{l.sheets ?? "—"}</span>
                <span className="min-w-0 flex-1">
                  {l.name}
                  <span className="block text-xs text-muted-foreground">
                    {num(l.partsArea)} м² деталей + {waste}% = {num(l.area)} м²
                    {l.sheet ? `, лист ${l.sheet.length}×${l.sheet.width}` : ", без размера листа — по м²"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {estimate.notes.map((n) => (
          <p key={n} className="text-xs text-warning">
            {n}
          </p>
        ))}
        <p className="text-xs text-muted-foreground">
          Оценка по наружным размерам шкафов: корпус, фасады, задние стенки, полки, столешница и цоколь. Раскрой, сборка и
          доставка — в коэффициенте.
        </p>
        {estimate.lines.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => void copy(estimateText(projectName, estimate.lines, waste), "Список материалов")}>
            Скопировать список материалов
          </Button>
        )}
      </Section>
      <Section title="Цена">
        <dl className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-sm" data-testid="materials-price">
          <dt>Материалы</dt>
          <dd className="text-right tabular-nums" data-testid="editor-materials-total">
            {fmt(price.materials)} ₸
          </dd>
          {price.price !== null && (
            <>
              <dt className="text-muted-foreground">Работы, услуги, доставка</dt>
              <dd className="text-right text-muted-foreground tabular-nums">{fmt(price.work!)} ₸</dd>
              <dt className="font-semibold">Цена кухни (× {num(price.coefficient!)})</dt>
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
      </Section>
    </>
  );
}
