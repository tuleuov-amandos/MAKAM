"use client";

import { newId } from "@makam/domain";
import { kitchenTariffSchema, TARIFF_UNITS, tariffFromLegacyPrices, type KitchenTariff, type TariffUnit } from "@makam/pricing";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Whole tenge from a text field: spaces ignored, anything else is 0. */
function tenge(text: string): number {
  const n = Number(text.replace(/\s/g, ""));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

function Money({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <Input
      aria-label={label}
      className="h-8 w-28 text-right tabular-nums"
      inputMode="numeric"
      value={String(value)}
      onChange={(e) => onChange(tenge(e.target.value))}
    />
  );
}

function Name({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <Input aria-label={label} className="h-8 min-w-40" value={value} onChange={(e) => onChange(e.target.value)} />;
}

const EMPTY: KitchenTariff = {
  materials: [{ id: "m1", name: "", perMeter: 0, tallPerSquareMeter: 0, sidePanel: 0 }],
  milling: [],
  backlight: null,
  extras: [],
  roundTo: 1,
};

/** Checks a tariff before saving: the message of the first problem, or null. */
export function tariffProblem(tariff: KitchenTariff | null): string | null {
  if (!tariff) return null;
  const r = kitchenTariffSchema.safeParse(tariff);
  if (r.success) return null;
  const issue = r.error.issues[0]!;
  return `Тарифы Makam: ${issue.message} (${issue.path.join(".")})`;
}

/**
 * Makam's client tariffs for the quick kitchen price (пог. м, м², шт). Filled by
 * hand or from the price file of the earlier MAKAM calculator.
 */
export function TariffEditor({ value, onChange }: { value: KitchenTariff | null; onChange: (t: KitchenTariff | null) => void }) {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function load(file: File) {
    try {
      const tariff = tariffFromLegacyPrices(JSON.parse(await file.text()));
      if (!tariff) return setNote({ ok: false, text: "В файле нет цен кухни старого калькулятора" });
      onChange(tariff);
      setNote({ ok: true, text: "Тарифы загружены — проверьте и нажмите «Сохранить прайс»" });
    } catch {
      setNote({ ok: false, text: "Файл не читается как JSON" });
    }
  }

  const importer = (
    <label className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-accent">
      Загрузить из файла старого калькулятора
      <input
        type="file"
        accept="application/json,.json"
        className="sr-only"
        data-testid="tariff-import"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void load(f);
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <div className="mt-8 border-t pt-6" data-testid="tariff-editor">
      <h2 className="font-semibold">Быстрая цена кухни (тарифы Makam), ₸ для клиента</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Цена по погонным метрам: кухня × тариф материала, высокие шкафы — по площади фасада, видимые боковины сверх одной,
        фрезеровка, подсветка и дополнительные позиции. Показывается в редакторе на панели «Цена».
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {importer}
        {!value && (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(structuredClone(EMPTY))}>
            Заполнить вручную
          </Button>
        )}
        {value && (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
            Убрать тарифы
          </Button>
        )}
        {note && <span className={note.ok ? "text-sm text-green-700" : "text-sm text-destructive"}>{note.text}</span>}
      </div>
      {value && <TariffTables value={value} onChange={onChange} />}
    </div>
  );
}

function TariffTables({ value: t, onChange }: { value: KitchenTariff; onChange: (t: KitchenTariff) => void }) {
  const set = (patch: Partial<KitchenTariff>) => onChange({ ...t, ...patch });
  const row = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
  const remove = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
  const th = "py-1 pr-2 text-left text-xs font-normal text-muted-foreground";
  const del = (onClick: () => void, label: string) => (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="px-2 text-muted-foreground hover:text-destructive">
      ×
    </button>
  );
  return (
    <div className="mt-4 grid gap-6">
      <div className="overflow-x-auto">
        <h3 className="mb-1 text-sm font-medium">Материалы</h3>
        <table className="text-sm">
          <thead>
            <tr>
              <th className={th}>Название</th>
              <th className={th}>за пог. м кухни</th>
              <th className={th}>высокие, за м² фасада</th>
              <th className={th}>боковина, шт</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {t.materials.map((m, i) => (
              <tr key={m.id} className="border-t">
                <td className="py-1 pr-2">
                  <Name label="Материал: название" value={m.name} onChange={(name) => set({ materials: row(t.materials, i, { name }) })} />
                </td>
                <td className="py-1 pr-2">
                  <Money label={`${m.name}: за пог. м`} value={m.perMeter} onChange={(perMeter) => set({ materials: row(t.materials, i, { perMeter }) })} />
                </td>
                <td className="py-1 pr-2">
                  <Money
                    label={`${m.name}: высокие за м²`}
                    value={m.tallPerSquareMeter}
                    onChange={(tallPerSquareMeter) => set({ materials: row(t.materials, i, { tallPerSquareMeter }) })}
                  />
                </td>
                <td className="py-1 pr-2">
                  <Money label={`${m.name}: боковина`} value={m.sidePanel} onChange={(sidePanel) => set({ materials: row(t.materials, i, { sidePanel }) })} />
                </td>
                <td>{t.materials.length > 1 && del(() => set({ materials: remove(t.materials, i) }), "Удалить материал")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => set({ materials: [...t.materials, { id: newId(), name: "", perMeter: 0, tallPerSquareMeter: 0, sidePanel: 0 }] })}
        >
          + Материал
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-medium">Фрезеровка (доплата за пог. м; стандартная входит)</h3>
          <table className="text-sm">
            <tbody>
              {t.milling.map((m, i) => (
                <tr key={m.id} className="border-t first:border-0">
                  <td className="py-1 pr-2">
                    <Name label="Фрезеровка: название" value={m.name} onChange={(name) => set({ milling: row(t.milling, i, { name }) })} />
                  </td>
                  <td className="py-1 pr-2">
                    <Money label={`${m.name}: за пог. м`} value={m.perMeter} onChange={(perMeter) => set({ milling: row(t.milling, i, { perMeter }) })} />
                  </td>
                  <td>{del(() => set({ milling: remove(t.milling, i) }), "Удалить фрезеровку")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button type="button" variant="ghost" size="sm" onClick={() => set({ milling: [...t.milling, { id: newId(), name: "", perMeter: 0 }] })}>
            + Фрезеровка
          </Button>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">Подсветка</h3>
          {t.backlight ? (
            <div className="grid gap-1 text-sm">
              {(
                [
                  ["firstMeter", "Первый метр"],
                  ["nextMeter", "Каждый следующий метр"],
                  ["powerBlock", "Блок питания"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-2">
                  {label}
                  <Money label={`Подсветка: ${label}`} value={t.backlight![key]} onChange={(v) => set({ backlight: { ...t.backlight!, [key]: v } })} />
                </label>
              ))}
              <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => set({ backlight: null })}>
                Без подсветки
              </Button>
            </div>
          ) : (
            <Button type="button" variant="ghost" size="sm" onClick={() => set({ backlight: { firstMeter: 0, nextMeter: 0, powerBlock: 0 } })}>
              + Подсветка
            </Button>
          )}
          <label className="mt-4 flex items-center justify-between gap-2 text-sm">
            Округлять итог до, ₸
            <Money label="Округлять итог до" value={t.roundTo} onChange={(roundTo) => set({ roundTo })} />
          </label>
        </div>
      </div>

      <div className="overflow-x-auto">
        <h3 className="mb-1 text-sm font-medium">Дополнительные позиции (ящики, механизмы, камень, зеркала…)</h3>
        <table className="text-sm">
          <tbody>
            {t.extras.map((e, i) => (
              <tr key={e.id} className="border-t first:border-0">
                <td className="py-1 pr-2">
                  <Name label="Позиция: название" value={e.name} onChange={(name) => set({ extras: row(t.extras, i, { name }) })} />
                </td>
                <td className="py-1 pr-2">
                  <select
                    aria-label={`${e.name}: единица`}
                    className="h-8 rounded-md border bg-card px-2"
                    value={e.unit}
                    onChange={(ev) => set({ extras: row(t.extras, i, { unit: ev.target.value as TariffUnit }) })}
                  >
                    {TARIFF_UNITS.map((u) => (
                      <option key={u}>{u}</option>
                    ))}
                  </select>
                </td>
                <td className="py-1 pr-2">
                  <Money label={`${e.name}: цена`} value={e.price} onChange={(price) => set({ extras: row(t.extras, i, { price }) })} />
                </td>
                <td>{del(() => set({ extras: remove(t.extras, i) }), "Удалить позицию")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => set({ extras: [...t.extras, { id: newId(), name: "", unit: "шт", price: 0 }] })}
        >
          + Позиция
        </Button>
      </div>
    </div>
  );
}
