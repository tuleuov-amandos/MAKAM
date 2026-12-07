"use client";

import type { Catalogue } from "@makam/calculation-engine";
import type { PriceList } from "@makam/pricing";

type Estimate = PriceList["estimate"];

const ROLES: { key: Exclude<keyof Estimate, "wastePercent">; label: string; optional?: boolean }[] = [
  { key: "carcass", label: "Корпус и полки" },
  { key: "front", label: "Фасады" },
  { key: "back", label: "Задние стенки" },
  { key: "worktop", label: "Столешница", optional: true },
  { key: "plinth", label: "Цоколь", optional: true },
];

/** Problem with the estimate settings before saving, or null. */
export function estimateProblem(wasteText: string): string | null {
  const t = wasteText.trim();
  if (t === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isInteger(n) && n >= 0 && n <= 100 ? null : "Процент отхода — целое число от 0 до 100";
}

/**
 * Which sheet material each part of a kitchen is priced in, and the waste share
 * added to the parts' area. Used by «Материалы» in the editor.
 */
export function EstimateEditor({
  value,
  onChange,
  wasteText,
  onWasteText,
  catalogue,
}: {
  value: Estimate;
  onChange: (e: Estimate) => void;
  wasteText: string;
  onWasteText: (t: string) => void;
  catalogue: Catalogue;
}) {
  return (
    <div className="mb-6 rounded-md border bg-muted/30 p-3" data-testid="estimate-editor">
      <h2 className="font-semibold">Материалы для расчёта кухни</h2>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
        Расход считается по площади: наружные размеры шкафов (корпус, полки, задние стенки, фасады), столешница и цоколь,
        плюс процент отхода, затем — целые листы. Стоимость = листы × цена за лист; цена кухни = стоимость × коэффициент.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ROLES.map((r) => (
          <label key={r.key} className="grid gap-1 text-sm">
            <span className="text-xs text-muted-foreground">
              {r.label}
              {r.optional ? " (необязательно)" : ""}
            </span>
            <select
              id={`estimate-${r.key}`}
              className="h-9 rounded-md border bg-card px-2"
              value={value[r.key] ?? ""}
              onChange={(e) => onChange({ ...value, [r.key]: e.target.value || null })}
            >
              <option value="">{r.optional ? "— не считать —" : "— выберите —"}</option>
              {catalogue.materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="grid gap-1 text-sm">
          <span className="text-xs text-muted-foreground">Отход, % к площади деталей</span>
          <input
            id="estimate-waste"
            className="h-9 rounded-md border bg-card px-2 text-right tabular-nums"
            inputMode="numeric"
            placeholder="например 20"
            value={wasteText}
            onChange={(e) => onWasteText(e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}
