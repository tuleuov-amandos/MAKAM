"use client";

import type { MaterialCutting } from "@makam/calculation-engine";
import type { SheetLayout } from "@makam/cutting-optimizer";
import type { PriceResult } from "@makam/pricing";
import type { ReactNode } from "react";

const fmt = (n: number) => n.toLocaleString("ru-RU");
const pct = (n: number) => `${(n * 100).toFixed(1).replace(".", ",")} %`;

function Block({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <section className="mt-6 rounded-lg border bg-card p-4" data-testid={testId}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** One sheet as a drawing: parts with their labels and sizes, offcuts shaded. */
function SheetMap({ sheet, layout, index }: { sheet: { length: number; width: number }; layout: SheetLayout; index: number }) {
  return (
    <figure className="grid gap-1">
      <figcaption className="text-xs text-muted-foreground">
        Лист {index + 1}: {layout.placements.length} дет., занято {pct(layout.usedArea / (sheet.length * sheet.width))}
      </figcaption>
      <svg viewBox={`0 0 ${sheet.length} ${sheet.width}`} className="w-full rounded border bg-[repeating-linear-gradient(45deg,#f2eee6,#f2eee6_20px,#e6e0d4_20px,#e6e0d4_40px)]">
        <rect x={0} y={0} width={sheet.length} height={sheet.width} fill="none" stroke="#8a8378" strokeWidth={6} />
        {layout.placements.map((p, i) => (
          <g key={i}>
            <rect x={p.x} y={p.y} width={p.length} height={p.width} fill="#fffdf8" stroke="#3b3a37" strokeWidth={3} />
            {p.length > 160 && p.width > 70 && (
              <text x={p.x + p.length / 2} y={p.y + p.width / 2} fontSize={Math.min(48, p.width / 3.2, p.length / 9)} textAnchor="middle" dominantBaseline="middle" fill="#3b3a37">
                {p.length}×{p.width}
              </text>
            )}
            <title>{`${p.label}: ${p.length} × ${p.width}${p.rotated ? " (повёрнута)" : ""}`}</title>
          </g>
        ))}
      </svg>
    </figure>
  );
}

export function CuttingSection({ plan }: { plan: MaterialCutting[] }) {
  return (
    <Block title="Раскрой" testId="cutting">
      <p className="mb-3 text-xs text-muted-foreground">
        Гильотинная эвристика (резы от края до края, как на форматно-раскроечном станке): быстрый рабочий вариант, а не
        минимально возможное число листов. Размеры — размеры распила.
      </p>
      <div className="grid gap-6">
        {plan.map((m) => (
          <div key={m.materialId} data-testid={`cutting-${m.materialId}`}>
            <h3 className="text-sm font-semibold">
              {m.name}
              {m.result && (
                <span className="ml-2 font-normal text-muted-foreground" data-testid="cutting-summary">
                  листов: {m.result.sheets.length}, использование {pct(m.result.utilisation)}, отход{" "}
                  {(m.result.wasteArea / 1e6).toFixed(2).replace(".", ",")} м²
                </span>
              )}
            </h3>
            {m.reason && <p className="text-sm text-muted-foreground">{m.reason}</p>}
            {m.result && m.result.unplaced.length > 0 && (
              <p className="text-sm text-destructive">
                Не помещаются на лист:{" "}
                {m.result.unplaced.map((u) => `${u.label} ${u.length}×${u.width} (${u.count} шт)`).join("; ")}
              </p>
            )}
            {m.result && m.sheet && (
              <div className="mt-2 grid gap-4 sm:grid-cols-2">
                {m.result.sheets.map((s, i) => (
                  <SheetMap key={i} sheet={m.sheet!} layout={s} index={i} />
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Block>
  );
}

const GROUPS = { material: "Материалы", edge: "Кромка", hardware: "Фурнитура" } as const;

export function CostSection({ price, priceListName }: { price: PriceResult | null; priceListName: string | null }) {
  if (!price) {
    return (
      <Block title="Стоимость" testId="cost">
        <p className="text-sm text-muted-foreground">
          Нет активного прайса.{" "}
          <a href="/production/prices" className="underline">
            Заполнить прайс
          </a>
        </p>
      </Block>
    );
  }
  return (
    <Block title={`Стоимость (прайс «${priceListName}»), ₸`} testId="cost">
      {price.missing.length > 0 && (
        <p className="mb-3 text-sm text-destructive" data-testid="cost-missing">
          Нет цены: {price.missing.join(", ")}. Итог неполный — эти позиции не учтены.
        </p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-normal" />
            <th className="py-1 font-normal" />
            <th className="py-1 text-right font-normal">Кол-во</th>
            <th className="py-1 text-right font-normal">Цена</th>
            <th className="py-1 text-right font-normal">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {price.lines.map((l, i) => (
            <tr key={i} className="border-t">
              <td className="py-1 pr-2 text-muted-foreground">{GROUPS[l.group]}</td>
              <td className="py-1 pr-2">{l.name}</td>
              <td className="py-1 pr-2 text-right tabular-nums">
                {String(l.quantity).replace(".", ",")} {l.unit}
              </td>
              <td className="py-1 pr-2 text-right tabular-nums">{l.unitPrice === null ? "—" : fmt(l.unitPrice)}</td>
              <td className="py-1 text-right tabular-nums">{l.amount === null ? "нет цены" : fmt(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 font-medium">
            <td colSpan={4} className="py-1">
              Материалы
            </td>
            <td className="py-1 text-right tabular-nums" data-testid="cost-total">
              {fmt(price.materials)}
            </td>
          </tr>
          {price.price === null ? (
            <tr>
              <td colSpan={5} className="py-1 text-destructive" data-testid="coefficient-missing">
                Коэффициент не задан в прайсе — цену для клиента посчитать нельзя.
              </td>
            </tr>
          ) : (
            <>
              <tr>
                <td colSpan={4} className="py-1">
                  Работы, услуги, доставка (материалы × {String(price.coefficient).replace(".", ",")} − материалы)
                </td>
                <td className="py-1 text-right tabular-nums" data-testid="work-total">
                  {fmt(price.work!)}
                </td>
              </tr>
              <tr className="text-base font-semibold">
                <td colSpan={4} className="py-1">
                  Цена для клиента (материалы × {String(price.coefficient).replace(".", ",")})
                </td>
                <td className="py-1 text-right tabular-nums" data-testid="price-total">
                  {fmt(price.price)}
                </td>
              </tr>
            </>
          )}
        </tfoot>
      </table>
    </Block>
  );
}
