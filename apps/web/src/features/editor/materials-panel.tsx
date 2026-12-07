"use client";

import { estimateMaterials, type Catalogue } from "@makam/calculation-engine";
import {
  setQuote,
  type ProjectDocument,
  type ProjectEstimate,
} from "@makam/domain";
import { calculatePrice, emptyEstimate } from "@makam/pricing";
import Link from "next/link";
import { useDeferredValue, useId, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { PriceListRecord } from "@/lib/prices";
import { estimateText } from "@/lib/order-lists";
import { Input } from "@/components/ui/input";
import { Section, tryChange } from "./fields";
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
  const change = (patch: Partial<ProjectEstimate>) =>
    tryChange(() =>
      store
        .getState()
        .apply((d) =>
          setQuote(d, { estimate: { ...d.quote.estimate, ...patch } }),
        ),
    );
  return (
    <>
      <ProjectMaterials doc={doc} data={data} change={change} />
      <MaterialsContent
        doc={doc}
        projectName={projectName}
        data={data}
        onMessage={onMessage}
      />
    </>
  );
}

const ROLES: {
  key: Exclude<keyof ProjectEstimate, "wastePercent">;
  label: string;
  optional?: boolean;
}[] = [
  { key: "carcass", label: "Корпус и полки" },
  { key: "front", label: "Фасады" },
  { key: "back", label: "Задние стенки" },
  { key: "worktop", label: "Столешница", optional: true },
  { key: "plinth", label: "Цоколь", optional: true },
];

/** The project's settings for the estimate: its own choice, else the active price list's. */
export function effectiveEstimate(doc: ProjectDocument, data: ProductionData) {
  const base = data.priceList?.prices.estimate ?? emptyEstimate();
  const own = doc.quote.estimate;
  return {
    carcass: own.carcass ?? base.carcass,
    front: own.front ?? base.front,
    back: own.back ?? base.back,
    worktop: own.worktop ?? base.worktop,
    plinth: own.plinth ?? base.plinth,
    wastePercent: own.wastePercent ?? base.wastePercent,
  };
}

/** Which sheet materials this kitchen is made of, chosen here; empty — as in the price list. */
function ProjectMaterials({
  doc,
  data,
  change,
}: {
  doc: ProjectDocument;
  data: ProductionData;
  change: (patch: Partial<ProjectEstimate>) => string | null;
}) {
  const base = data.priceList?.prices.estimate ?? emptyEstimate();
  const own = doc.quote.estimate;
  const name = (id: string | null) =>
    data.catalogue.materials.find((m) => m.id === id)?.name ?? null;
  if (data.catalogue.materials.length === 0) {
    return (
      <Section title="Из чего кухня">
        <p
          className="text-sm text-muted-foreground"
          data-testid="materials-no-catalogue"
        >
          В каталоге нет материалов.{" "}
          <Link href="/production" className="underline">
            Добавить материалы
          </Link>
        </p>
      </Section>
    );
  }
  return (
    <Section title="Из чего кухня">
      <div className="grid grid-cols-2 gap-2">
        {ROLES.map((r) => {
          const fallback = name(base[r.key]);
          return (
            <label key={r.key} className="grid min-w-0 gap-1">
              <span className="text-xs text-muted-foreground">{r.label}</span>
              <select
                className="h-8 min-w-0 rounded-md border bg-card px-2 text-sm"
                data-testid={`estimate-${r.key}`}
                value={own[r.key] ?? ""}
                onChange={(e) => change({ [r.key]: e.target.value || null })}
              >
                <option value="">
                  {fallback
                    ? `Как в прайсе: ${fallback}`
                    : r.optional
                      ? "— не считать —"
                      : "— выберите —"}
                </option>
                {data.catalogue.materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <WasteField
          value={own.wastePercent}
          fallback={base.wastePercent}
          onCommit={(wastePercent) => change({ wastePercent })}
        />
      </div>
    </Section>
  );
}

function WasteField({
  value,
  fallback,
  onCommit,
}: {
  value: number | null;
  fallback: number | null;
  onCommit: (v: number | null) => string | null;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    const t = draft.trim();
    const v = t === "" ? null : Number(t.replace(",", "."));
    const problem =
      v !== null && !(Number.isInteger(v) && v >= 0 && v <= 100)
        ? "Целое число от 0 до 100"
        : onCommit(v);
    setError(problem);
    if (!problem) setDraft(null);
  }
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        Отход, %
      </label>
      <Input
        id={id}
        className="h-8 text-right tabular-nums"
        inputMode="numeric"
        data-testid="estimate-waste"
        placeholder={
          fallback === null ? "например 20" : `как в прайсе: ${fallback}`
        }
        value={draft ?? (value === null ? "" : String(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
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
  const settings = effectiveEstimate(doc, data);
  const estimate = estimateMaterials(doc, settings, data.catalogue);
  if (!estimate.ok) {
    return (
      <Section title="Материалы">
        <div data-testid="materials-unavailable" className="grid gap-2 text-sm">
          <p>Выберите выше, из чего кухня, — и здесь появятся листы и цена:</p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {estimate.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Выбор по умолчанию для всех проектов — на странице{" "}
            <Link href="/production/prices" className="underline">
              «Прайс»
            </Link>
            .
          </p>
        </div>
      </Section>
    );
  }

  const price = list
    ? calculatePrice(
        {
          materials: estimate.lines.map((l) => ({
            id: l.materialId,
            name: l.name,
            area: l.area,
            sheets: l.sheets,
          })),
          edgeBands: [],
          hardware: [],
        },
        list.prices,
      )
    : null;
  const waste = settings.wastePercent!;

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
          <p className="text-sm text-muted-foreground">
            Добавьте шкафы — здесь появится расход материалов.
          </p>
        ) : (
          <ul className="grid gap-1.5 text-sm" data-testid="materials-sheets">
            {estimate.lines.map((l) => (
              <li key={l.materialId} className="flex items-baseline gap-2">
                <span className="min-w-8 text-right font-semibold tabular-nums">
                  {l.sheets ?? "—"}
                </span>
                <span className="min-w-0 flex-1">
                  {l.name}
                  <span className="block text-xs text-muted-foreground">
                    {num(l.partsArea)} м² деталей + {waste}% = {num(l.area)} м²
                    {l.sheet
                      ? `, лист ${l.sheet.length}×${l.sheet.width}`
                      : ", без размера листа — по м²"}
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
          Оценка по наружным размерам шкафов: корпус, фасады, задние стенки,
          полки, столешница и цоколь. Раскрой, сборка и доставка — в
          коэффициенте.
        </p>
        {estimate.lines.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void copy(
                estimateText(projectName, estimate.lines, waste),
                "Список материалов",
              )
            }
          >
            Скопировать список материалов
          </Button>
        )}
      </Section>
      <Section title="Цена">
        {!price && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="materials-no-price"
          >
            Нет активного прайса.{" "}
            <Link href="/production/prices" className="underline">
              Заполнить прайс
            </Link>
          </p>
        )}
        {price && (
          <dl
            className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-sm"
            data-testid="materials-price"
          >
            <dt>Материалы</dt>
            <dd
              className="text-right tabular-nums"
              data-testid="editor-materials-total"
            >
              {fmt(price.materials)} ₸
            </dd>
            {price.price !== null && (
              <>
                <dt className="text-muted-foreground">
                  Работы, услуги, доставка
                </dt>
                <dd className="text-right text-muted-foreground tabular-nums">
                  {fmt(price.work!)} ₸
                </dd>
                <dt className="font-semibold">
                  Цена кухни (× {num(price.coefficient!)})
                </dt>
                <dd
                  className="text-right font-semibold tabular-nums"
                  data-testid="editor-price"
                >
                  {fmt(price.price)} ₸
                </dd>
              </>
            )}
            {price.price === null && (
              <dd className="col-span-2 text-xs text-destructive">
                Коэффициент не задан в прайсе
              </dd>
            )}
            {price.missing.length > 0 && (
              <dd className="col-span-2 text-xs text-destructive">
                Нет цены: {price.missing.join(", ")} — итог неполный
              </dd>
            )}
          </dl>
        )}
      </Section>
    </>
  );
}
