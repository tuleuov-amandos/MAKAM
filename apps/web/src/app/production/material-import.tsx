"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { parseMaterialTable } from "@/lib/material-import";

const KIND = { chipboard: "ЛДСП", mdf: "МДФ", hdf: "ХДФ", plywood: "Фанера", worktop: "Столешница", other: "Другое" } as const;
const fmt = (n: number) => n.toLocaleString("ru-RU");

/**
 * Many materials at once: a table copied from Excel or a CSV file. Rows are
 * checked here first (what will be added, what is wrong); prices go to the
 * active price list.
 */
export function MaterialImport({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const parsed = text.trim() ? parseMaterialTable(text) : null;

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/catalog/materials-import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Ошибка ${res.status}`);
      setResult({
        ok: true,
        text:
          `Добавлено: ${body.created}, обновлено: ${body.updated}.` +
          (body.priced > 0 ? ` Цены за лист (${body.priced}) записаны в прайс «${body.priceList}».` : ""),
      });
      setText("");
      onDone();
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-lg border bg-card p-4" data-testid="material-import">
      <summary className="cursor-pointer font-semibold">Загрузить материалы с ценами из таблицы (Excel, CSV)</summary>
      <p className="mt-2 text-sm text-muted-foreground">
        Скопируйте таблицу из Excel вместе со строкой заголовков и вставьте сюда, или выберите файл CSV. Столбцы:{" "}
        <b>Тип</b> (ЛДСП, МДФ, ХДФ, Фанера, Столешница), <b>Название</b>, Производитель, Артикул, Длина, Ширина, <b>Толщина</b> (мм),
        Цена (₸ за лист), Текстура (да/нет). Материал с тем же артикулом (или названием) обновляется; цены попадают в
        активный прайс.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="inline-flex h-8 cursor-pointer items-center rounded-md border px-3 text-sm hover:bg-accent">
          Выбрать файл
          <input
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            className="sr-only"
            data-testid="material-import-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <textarea
        aria-label="Таблица материалов"
        className="mt-2 h-32 w-full rounded-md border bg-background p-2 font-mono text-xs"
        placeholder={"Тип\tНазвание\tПроизводитель\tАртикул\tДлина\tШирина\tТолщина\tЦена\tТекстура"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setResult(null);
        }}
      />
      {parsed && (
        <div className="mt-2 grid gap-2 text-sm">
          {parsed.errors.length > 0 && (
            <ul className="list-disc pl-5 text-destructive" data-testid="material-import-errors">
              {parsed.errors.slice(0, 10).map((e) => (
                <li key={e}>{e}</li>
              ))}
              {parsed.errors.length > 10 && <li>и ещё {parsed.errors.length - 10}</li>}
            </ul>
          )}
          {parsed.rows.length > 0 && (
            <div className="max-h-64 overflow-auto rounded border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                  <tr>
                    <th className="p-1 font-normal">Тип</th>
                    <th className="p-1 font-normal">Название</th>
                    <th className="p-1 font-normal">Артикул</th>
                    <th className="p-1 font-normal">Лист, мм</th>
                    <th className="p-1 text-right font-normal">Цена, ₸</th>
                    <th className="p-1 font-normal">Текстура</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.map((r) => (
                    <tr key={r.line} className="border-t">
                      <td className="p-1">{KIND[r.kind]}</td>
                      <td className="p-1">{r.name}</td>
                      <td className="p-1">{[r.supplier, r.article].filter(Boolean).join(" · ")}</td>
                      <td className="p-1 tabular-nums">
                        {r.sheetLength ? `${r.sheetLength}×${r.sheetWidth}×` : ""}
                        {r.thickness}
                      </td>
                      <td className="p-1 text-right tabular-nums">{r.price === null ? "—" : fmt(r.price)}</td>
                      <td className="p-1">{r.grain ? "да" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsed.rows.length > 0 && (
            <div>
              <Button type="button" onClick={() => void send()} disabled={busy} data-testid="material-import-submit">
                Загрузить {parsed.rows.length} {parsed.errors.length > 0 ? "(строки с ошибками будут пропущены)" : ""}
              </Button>
            </div>
          )}
        </div>
      )}
      {result && (
        <p className={result.ok ? "mt-2 text-sm text-green-700" : "mt-2 text-sm text-destructive"} data-testid="material-import-result">
          {result.text}
        </p>
      )}
    </details>
  );
}
