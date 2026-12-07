"use client";

import type { Catalogue } from "@makam/calculation-engine";
import type { PriceList } from "@makam/pricing";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PriceListRecord } from "@/lib/prices";
import { cn } from "@/lib/utils";

/** Form values: text per price key, "" — no price. */
type Form = Record<string, string>;

function toForm(p: PriceList): Form {
  const f: Form = { markupPercent: String(p.markupPercent) };
  for (const [id, v] of Object.entries(p.materials)) {
    f[`m:${id}:sheet`] = v.perSheet === null ? "" : String(v.perSheet);
    f[`m:${id}:m2`] = v.perSquareMeter === null ? "" : String(v.perSquareMeter);
  }
  for (const [id, v] of Object.entries(p.edgeBands)) f[`e:${id}`] = String(v);
  for (const [id, v] of Object.entries(p.hardware)) f[`h:${id}`] = String(v);
  for (const [k, v] of Object.entries(p.services)) f[`s:${k}`] = v === null ? "" : String(v);
  return f;
}

function fromForm(f: Form, keys: { materials: string[]; edges: string[]; hardware: string[] }): { prices?: PriceList; error?: string } {
  const num = (key: string): number | null | "bad" => {
    const raw = (f[key] ?? "").trim().replace(/\s/g, "");
    if (raw === "") return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : "bad";
  };
  const bad = () => ({ error: "Цены — целые числа тенге без копеек (или пусто)" });
  const markup = num("markupPercent");
  if (markup === "bad") return bad();
  const prices: PriceList = {
    markupPercent: markup ?? 0,
    materials: {},
    edgeBands: {},
    hardware: {},
    services: { cuttingPerSheet: null, edgingPerMeter: null, assemblyPerCabinet: null },
  };
  for (const id of keys.materials) {
    const perSheet = num(`m:${id}:sheet`);
    const perSquareMeter = num(`m:${id}:m2`);
    if (perSheet === "bad" || perSquareMeter === "bad") return bad();
    if (perSheet !== null || perSquareMeter !== null) prices.materials[id] = { perSheet, perSquareMeter };
  }
  for (const id of keys.edges) {
    const v = num(`e:${id}`);
    if (v === "bad") return bad();
    if (v !== null) prices.edgeBands[id] = v;
  }
  for (const key of keys.hardware) {
    const v = num(`h:${key}`);
    if (v === "bad") return bad();
    if (v !== null) prices.hardware[key] = v;
  }
  for (const k of ["cuttingPerSheet", "edgingPerMeter", "assemblyPerCabinet"] as const) {
    const v = num(`s:${k}`);
    if (v === "bad") return bad();
    prices.services[k] = v;
  }
  return { prices };
}

function PriceInput({ id, label, form, setForm }: { id: string; label: string; form: Form; setForm: (f: Form) => void }) {
  return (
    <Input
      aria-label={label}
      className="h-8 w-28 text-right tabular-nums"
      inputMode="numeric"
      value={form[id] ?? ""}
      onChange={(e) => setForm({ ...form, [id]: e.target.value })}
    />
  );
}

export function PricesEditor({
  initialLists,
  catalogue,
  slideId,
  slideLengths,
}: {
  initialLists: PriceListRecord[];
  catalogue: Catalogue;
  slideId: string | null;
  slideLengths: number[];
}) {
  const [lists, setLists] = useState(initialLists);
  const [currentId, setCurrentId] = useState(initialLists[0]?.id ?? null);
  const current = lists.find((l) => l.id === currentId) ?? null;
  const [form, setForm] = useState<Form>(() => (current ? toForm(current.prices) : {}));
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Hardware keys: each item, plus runner lengths as variants of the runner item.
  const hardwareKeys = catalogue.hardware.flatMap((h) => [
    { key: h.id, label: `${h.name}, ${h.unit}` },
    ...(h.id === slideId ? slideLengths.map((l) => ({ key: `${h.id}:${l} мм`, label: `${h.name} ${l} мм, ${h.unit}` })) : []),
  ]);

  async function call(url: string, method: string, body: unknown) {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `Ошибка ${res.status}`);
    return json.priceList as PriceListRecord;
  }

  function choose(id: string) {
    const l = lists.find((x) => x.id === id);
    if (!l) return;
    setCurrentId(id);
    setForm(toForm(l.prices));
    setMessage(null);
  }

  async function create(copy: boolean) {
    try {
      const created = await call("/api/price-lists", "POST", { name: newName.trim() || "Прайс", copyFrom: copy ? currentId : null });
      setLists([...lists, created]);
      setNewName("");
      choose(created.id);
      setCurrentId(created.id);
      setForm(toForm(created.prices));
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function save() {
    if (!current) return;
    const { prices, error } = fromForm(form, {
      materials: catalogue.materials.map((m) => m.id),
      edges: catalogue.edgeBands.map((e) => e.id),
      hardware: hardwareKeys.map((h) => h.key),
    });
    if (!prices) return setMessage({ ok: false, text: error! });
    try {
      const saved = await call(`/api/price-lists/${current.id}`, "PATCH", { prices });
      setLists(lists.map((l) => (l.id === saved.id ? saved : l)));
      setMessage({ ok: true, text: "Сохранено" });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function activate() {
    if (!current) return;
    try {
      const saved = await call(`/api/price-lists/${current.id}`, "PATCH", { active: true });
      setLists(lists.map((l) => (l.id === saved.id ? saved : { ...l, active: false })));
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div className="mt-6 grid gap-6">
      <section className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        {lists.length > 0 && (
          <div className="grid gap-1">
            <label htmlFor="price-list" className="text-xs text-muted-foreground">
              Прайс
            </label>
            <select
              id="price-list"
              className="h-9 rounded-md border bg-card px-2 text-sm"
              value={currentId ?? ""}
              onChange={(e) => choose(e.target.value)}
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                  {l.active ? " (активный)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        {current && !current.active && (
          <Button type="button" variant="outline" onClick={activate}>
            Сделать активным
          </Button>
        )}
        <div className="grid gap-1">
          <label htmlFor="new-price-list" className="text-xs text-muted-foreground">
            Новый прайс
          </label>
          <Input id="new-price-list" placeholder="Название" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </div>
        <Button type="button" variant="outline" onClick={() => create(false)} data-testid="create-price-list">
          Создать пустой
        </Button>
        {current && (
          <Button type="button" variant="outline" onClick={() => create(true)}>
            Создать копию текущего
          </Button>
        )}
      </section>

      {current && (
        <section className="rounded-lg border bg-card p-4" data-testid="price-form">
          <div className="grid gap-6 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 font-semibold">Материалы, ₸</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="font-normal" />
                    <th className="font-normal">за лист</th>
                    <th className="font-normal">за м²</th>
                  </tr>
                </thead>
                <tbody>
                  {catalogue.materials.map((m) => (
                    <tr key={m.id} className="border-t">
                      <td className="py-1 pr-2">{m.name}</td>
                      <td className="py-1 pr-2">
                        <PriceInput id={`m:${m.id}:sheet`} label={`${m.name}: цена за лист`} form={form} setForm={setForm} />
                      </td>
                      <td className="py-1">
                        <PriceInput id={`m:${m.id}:m2`} label={`${m.name}: цена за м²`} form={form} setForm={setForm} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h2 className="mt-5 mb-2 font-semibold">Кромка, ₸ за м</h2>
              <table className="w-full text-sm">
                <tbody>
                  {catalogue.edgeBands.map((e) => (
                    <tr key={e.id} className="border-t first:border-0">
                      <td className="py-1 pr-2">{e.name}</td>
                      <td className="py-1">
                        <PriceInput id={`e:${e.id}`} label={`${e.name}: цена за метр`} form={form} setForm={setForm} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h2 className="mb-2 font-semibold">Фурнитура, ₸ за единицу</h2>
              <table className="w-full text-sm">
                <tbody>
                  {hardwareKeys.map((h) => (
                    <tr key={h.key} className="border-t first:border-0">
                      <td className="py-1 pr-2">{h.label}</td>
                      <td className="py-1">
                        <PriceInput id={`h:${h.key}`} label={`${h.label}: цена`} form={form} setForm={setForm} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {slideLengths.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground">Цена длины направляющих важнее общей цены направляющих.</p>
              )}
              <h2 className="mt-5 mb-2 font-semibold">Услуги и наценка</h2>
              <table className="w-full text-sm">
                <tbody>
                  {(
                    [
                      ["s:cuttingPerSheet", "Распил, ₸ за лист"],
                      ["s:edgingPerMeter", "Кромкование, ₸ за м"],
                      ["s:assemblyPerCabinet", "Сборка, ₸ за шкаф"],
                      ["markupPercent", "Наценка, %"],
                    ] as const
                  ).map(([key, label]) => (
                    <tr key={key} className="border-t first:border-0">
                      <td className="py-1 pr-2">{label}</td>
                      <td className="py-1">
                        <PriceInput id={key} label={label} form={form} setForm={setForm} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Button type="button" onClick={save} data-testid="save-prices">
              Сохранить прайс
            </Button>
            {message && (
              <p className={cn("text-sm", message.ok ? "text-green-700" : "text-destructive")} data-testid="prices-message">
                {message.text}
              </p>
            )}
          </div>
        </section>
      )}
      {!current && message && <p className="text-sm text-destructive">{message.text}</p>}
    </div>
  );
}
