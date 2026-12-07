"use client";

import { lowerRunLength, setQuote, type ProjectDocument, type QuoteChoices } from "@makam/domain";
import { tariffPrice, type KitchenTariff } from "@makam/pricing";
import Link from "next/link";
import { useStore } from "zustand";
import { NumberField, Section, Segmented, tryChange } from "./fields";
import type { EditorStore } from "./store";

const fmt = (n: number) => n.toLocaleString("ru-RU");
const num = (n: number) => String(n).replace(".", ",");
const STANDARD = "__standard__";

/** Tall cabinets of the design: their fronts are priced by area. */
export function tallFronts(doc: ProjectDocument) {
  return doc.items.filter((i) => i.kind === "tall").map((i) => ({ width: i.width, height: i.height }));
}

/**
 * Quick client price by Makam's tariffs: running metres of the kitchen ×
 * tariff of the material, tall cabinets by front area, and the options chosen
 * here. The quantities come from the design; the tariffs from the active price list.
 */
export function QuotePanel({ store, tariff }: { store: EditorStore; tariff: KitchenTariff | null }) {
  const doc = useStore(store, (s) => s.doc);
  if (!tariff) {
    return (
      <Section title="Быстрая цена">
        <p className="text-sm text-muted-foreground" data-testid="quote-no-tariff">
          В активном прайсе нет тарифов Makam.{" "}
          <Link href="/production/prices" className="underline">
            Заполнить прайс
          </Link>
        </p>
      </Section>
    );
  }
  const q = doc.quote;
  const change = (patch: Partial<QuoteChoices>) => tryChange(() => store.getState().apply((d) => setQuote(d, patch)));
  const autoLength = lowerRunLength(doc);
  const length = q.length ?? autoLength;
  const tall = tallFronts(doc);
  const result = tariffPrice(tariff, {
    materialId: q.materialId,
    millingId: q.millingId,
    length,
    tall,
    visibleSides: q.visibleSides,
    backlight: q.backlight,
    powerBlocks: q.powerBlocks,
    extras: q.extras,
  });
  const intRange = (min: number, max: number, unit: string, commit: (v: number) => string | null) => (v: number) =>
    Number.isInteger(v) && v >= min && v <= max ? commit(v) : `Целое число от ${min} до ${max}${unit}`;

  return (
    <>
      <Section title="Параметры">
        <Segmented
          label="Материал"
          value={q.materialId ?? ""}
          options={tariff.materials.map((m) => ({ value: m.id, label: m.name }))}
          onChange={(materialId) => change({ materialId })}
          testId="quote-material"
        />
        {tariff.milling.length > 0 && (
          <Segmented
            label="Фрезеровка"
            value={q.millingId ?? STANDARD}
            options={[{ value: STANDARD, label: "Стандартная" }, ...tariff.milling.map((m) => ({ value: m.id, label: m.name }))]}
            onChange={(v) => change({ millingId: v === STANDARD ? null : v })}
            testId="quote-milling"
          />
        )}
        <Segmented
          label="Видимые боковины (одна входит в цену)"
          value={String(q.visibleSides)}
          options={["0", "1", "2", "3", "4"].map((v) => ({ value: v, label: v }))}
          onChange={(v) => change({ visibleSides: Number(v) })}
          testId="quote-sides"
        />
        <div className="grid gap-1">
          <NumberField
            label="Длина кухни, погонные метры"
            value={length}
            onCommit={intRange(1, 100_000, " мм", (v) => change({ length: v }))}
            testId="quote-length"
          />
          <p className="text-xs text-muted-foreground">
            {q.length === null ? (
              <>Сумма ширин нижних шкафов: {fmt(autoLength)} мм.</>
            ) : (
              <>
                Задано вручную.{" "}
                <button type="button" className="underline" onClick={() => change({ length: null })}>
                  По нижним шкафам ({fmt(autoLength)} мм)
                </button>
              </>
            )}{" "}
            Высоких шкафов: {tall.length}.
          </p>
        </div>
        {tariff.backlight && (
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Подсветка"
              value={q.backlight}
              onCommit={intRange(0, 100_000, " мм", (backlight) => change({ backlight }))}
            />
            <NumberField
              label="Блоков питания"
              suffix=""
              value={q.powerBlocks}
              onCommit={intRange(0, 20, "", (powerBlocks) => change({ powerBlocks }))}
            />
          </div>
        )}
      </Section>
      {tariff.extras.length > 0 && (
        <Section title="Дополнительные позиции">
          <div className="grid grid-cols-2 gap-2">
            {tariff.extras.map((e) => (
              <NumberField
                key={e.id}
                label={`${e.name}, ${fmt(e.price)} ₸`}
                suffix={e.unit}
                value={q.extras[e.id] ?? 0}
                onCommit={(v) =>
                  v >= 0 && v <= 10_000 && Math.round(v * 100) === v * 100
                    ? change({ extras: { ...q.extras, [e.id]: v } })
                    : "От 0, не больше двух знаков после запятой"
                }
              />
            ))}
          </div>
        </Section>
      )}
      <Section title="Цена по тарифам">
        {!result.ok ? (
          <p className="text-sm text-muted-foreground">{result.reason}</p>
        ) : (
          <table className="w-full text-sm" data-testid="quote-lines">
            <tbody>
              {result.lines.map((l, i) => (
                <tr key={i} className="border-t first:border-0 align-top">
                  <td className="py-1 pr-2">
                    {l.name}
                    <span className="block text-xs text-muted-foreground">
                      {num(l.quantity)} {l.unit} × {fmt(l.unitPrice)}
                    </span>
                  </td>
                  <td className="py-1 text-right tabular-nums">{fmt(l.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 text-base font-semibold">
                <td className="py-1">Итого{tariff.roundTo > 1 ? ` (округл. до ${fmt(tariff.roundTo)})` : ""}</td>
                <td className="py-1 text-right tabular-nums" data-testid="quote-total">
                  {fmt(result.total)} ₸
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </Section>
    </>
  );
}
