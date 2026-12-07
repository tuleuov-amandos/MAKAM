"use client";

import type { Catalogue } from "@makam/calculation-engine";
import { emptyEstimate, type PriceList } from "@makam/pricing";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PriceListRecord } from "@/lib/prices";
import { cn } from "@/lib/utils";
import { PRODUCTION_DETAILS } from "@/lib/features";
import { EstimateEditor, estimateProblem } from "./estimate-editor";
import { TariffEditor, tariffProblem } from "./tariff-editor";

/** Form values: text per price key, "" — no price. */
type Form = Record<string, string>;

function toForm(p: PriceList): Form {
  const f: Form = {
    coefficient:
      p.coefficient === null ? "" : String(p.coefficient).replace(".", ","),
  };
  for (const [id, v] of Object.entries(p.materials)) {
    f[`m:${id}:sheet`] = v.perSheet === null ? "" : String(v.perSheet);
    f[`m:${id}:m2`] = v.perSquareMeter === null ? "" : String(v.perSquareMeter);
  }
  for (const [id, v] of Object.entries(p.edgeBands)) f[`e:${id}`] = String(v);
  for (const [id, v] of Object.entries(p.hardware)) f[`h:${id}`] = String(v);
  return f;
}

function fromForm(
  f: Form,
  keys: { materials: string[]; edges: string[]; hardware: string[] },
): { prices?: PriceList; error?: string } {
  const num = (key: string): number | null | "bad" => {
    const raw = (f[key] ?? "").trim().replace(/\s/g, "");
    if (raw === "") return null;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 0 ? n : "bad";
  };
  const bad = () => ({
    error: "Цены — целые числа тенге без копеек (или пусто)",
  });
  const rawK = (f.coefficient ?? "").trim().replace(",", ".");
  const k = rawK === "" ? null : Number(rawK);
  if (
    k !== null &&
    !(
      Number.isFinite(k) &&
      k >= 1 &&
      k <= 100 &&
      Math.round(k * 100) === k * 100
    )
  ) {
    return {
      error:
        "Коэффициент — число от 1 до 100, не больше двух знаков после запятой (например 3 или 2,5)",
    };
  }
  const prices: PriceList = {
    coefficient: k,
    materials: {},
    edgeBands: {},
    hardware: {},
    estimate: emptyEstimate(),
    kitchenTariff: null,
  };
  for (const id of keys.materials) {
    const perSheet = num(`m:${id}:sheet`);
    const perSquareMeter = num(`m:${id}:m2`);
    if (perSheet === "bad" || perSquareMeter === "bad") return bad();
    if (perSheet !== null || perSquareMeter !== null)
      prices.materials[id] = { perSheet, perSquareMeter };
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
  return { prices };
}

const wasteText = (v: number | null) => (v === null ? "" : String(v));

function PriceInput({
  id,
  label,
  form,
  setForm,
}: {
  id: string;
  label: string;
  form: Form;
  setForm: (f: Form) => void;
}) {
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
  const [form, setForm] = useState<Form>(() =>
    current ? toForm(current.prices) : {},
  );
  const [tariff, setTariff] = useState(current?.prices.kitchenTariff ?? null);
  const [estimate, setEstimate] = useState(
    current?.prices.estimate ?? emptyEstimate(),
  );
  const [waste, setWaste] = useState(
    wasteText(current?.prices.estimate.wastePercent ?? null),
  );
  const [newName, setNewName] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  // Hardware keys: each item, plus runner lengths as variants of the runner item.
  const hardwareKeys = catalogue.hardware.flatMap((h) => [
    { key: h.id, label: `${h.name}, ${h.unit}` },
    ...(h.id === slideId
      ? slideLengths.map((l) => ({
          key: `${h.id}:${l} мм`,
          label: `${h.name} ${l} мм, ${h.unit}`,
        }))
      : []),
  ]);

  async function call(url: string, method: string, body: unknown) {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? `Ошибка ${res.status}`);
    return json.priceList as PriceListRecord;
  }

  function choose(id: string) {
    const l = lists.find((x) => x.id === id);
    if (!l) return;
    setCurrentId(id);
    setForm(toForm(l.prices));
    setTariff(l.prices.kitchenTariff);
    setEstimate(l.prices.estimate);
    setWaste(wasteText(l.prices.estimate.wastePercent));
    setMessage(null);
  }

  async function create(copy: boolean) {
    try {
      const created = await call("/api/price-lists", "POST", {
        name: newName.trim() || "Прайс",
        copyFrom: copy ? currentId : null,
      });
      setLists([...lists, created]);
      setNewName("");
      choose(created.id);
      setCurrentId(created.id);
      setForm(toForm(created.prices));
      setTariff(created.prices.kitchenTariff);
      setEstimate(created.prices.estimate);
      setWaste(wasteText(created.prices.estimate.wastePercent));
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
    const problem = estimateProblem(waste) ?? tariffProblem(tariff);
    if (problem) return setMessage({ ok: false, text: problem });
    const wastePercent = waste.trim() === "" ? null : Number(waste.trim());
    try {
      const saved = await call(`/api/price-lists/${current.id}`, "PATCH", {
        prices: {
          ...prices,
          estimate: { ...estimate, wastePercent },
          kitchenTariff: tariff,
        },
      });
      setLists(lists.map((l) => (l.id === saved.id ? saved : l)));
      setMessage({ ok: true, text: "Сохранено" });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function activate() {
    if (!current) return;
    try {
      const saved = await call(`/api/price-lists/${current.id}`, "PATCH", {
        active: true,
      });
      setLists(
        lists.map((l) => (l.id === saved.id ? saved : { ...l, active: false })),
      );
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div className="mt-6 grid gap-6">
      <section className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
        {lists.length > 0 && (
          <div className="grid gap-1">
            <label
              htmlFor="price-list"
              className="text-xs text-muted-foreground"
            >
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
          <label
            htmlFor="new-price-list"
            className="text-xs text-muted-foreground"
          >
            Новый прайс
          </label>
          <Input
            id="new-price-list"
            placeholder="Название"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => create(false)}
          data-testid="create-price-list"
        >
          Создать пустой
        </Button>
        {current && (
          <Button type="button" variant="outline" onClick={() => create(true)}>
            Создать копию текущего
          </Button>
        )}
      </section>

      {current && (
        <section
          className="rounded-lg border bg-card p-4"
          data-testid="price-form"
        >
          <div className="mb-6 rounded-md border bg-muted/30 p-3">
            <label htmlFor="coefficient" className="font-semibold">
              Коэффициент
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Input
                id="coefficient"
                className="h-9 w-24 text-right tabular-nums"
                inputMode="decimal"
                placeholder="3"
                value={form.coefficient ?? ""}
                onChange={(e) =>
                  setForm({ ...form, coefficient: e.target.value })
                }
              />
              <p className="max-w-xl text-sm text-muted-foreground">
                Цена для клиента = стоимость материалов × коэффициент. Работы,
                услуги и доставка входят в коэффициент, отдельно их вводить не
                нужно. Можно дробный: 2,5.
              </p>
            </div>
          </div>
          <EstimateEditor
            value={estimate}
            onChange={setEstimate}
            wasteText={waste}
            onWasteText={setWaste}
            catalogue={catalogue}
          />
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
                        <PriceInput
                          id={`m:${m.id}:sheet`}
                          label={`${m.name}: цена за лист`}
                          form={form}
                          setForm={setForm}
                        />
                      </td>
                      <td className="py-1">
                        <PriceInput
                          id={`m:${m.id}:m2`}
                          label={`${m.name}: цена за м²`}
                          form={form}
                          setForm={setForm}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {PRODUCTION_DETAILS && (
                <>
                  <h2 className="mt-5 mb-2 font-semibold">Кромка, ₸ за м</h2>
                  <table className="w-full text-sm">
                    <tbody>
                      {catalogue.edgeBands.map((e) => (
                        <tr key={e.id} className="border-t first:border-0">
                          <td className="py-1 pr-2">{e.name}</td>
                          <td className="py-1">
                            <PriceInput
                              id={`e:${e.id}`}
                              label={`${e.name}: цена за метр`}
                              form={form}
                              setForm={setForm}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
            {PRODUCTION_DETAILS && (
              <div>
                <h2 className="mb-2 font-semibold">Фурнитура, ₸ за единицу</h2>
                <table className="w-full text-sm">
                  <tbody>
                    {hardwareKeys.map((h) => (
                      <tr key={h.key} className="border-t first:border-0">
                        <td className="py-1 pr-2">{h.label}</td>
                        <td className="py-1">
                          <PriceInput
                            id={`h:${h.key}`}
                            label={`${h.label}: цена`}
                            form={form}
                            setForm={setForm}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {slideLengths.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Цена длины направляющих важнее общей цены направляющих.
                  </p>
                )}
              </div>
            )}
          </div>
          <TariffEditor value={tariff} onChange={setTariff} />
          <div className="mt-4 flex items-center gap-3">
            <Button type="button" onClick={save} data-testid="save-prices">
              Сохранить прайс
            </Button>
            {message && (
              <p
                className={cn(
                  "text-sm",
                  message.ok ? "text-green-700" : "text-destructive",
                )}
                data-testid="prices-message"
              >
                {message.text}
              </p>
            )}
          </div>
        </section>
      )}
      {!current && message && (
        <p className="text-sm text-destructive">{message.text}</p>
      )}
    </div>
  );
}
