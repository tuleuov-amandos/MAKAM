"use client";

import { KITCHEN_LAYOUT_INFO, KITCHEN_LAYOUTS, type KitchenLayout } from "@makam/cabinet-library";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { newProjectDocument, ROOM_SHAPES, roomTemplateSchema, type RoomShape, type RoomTemplate } from "@/lib/new-project";
import { cn } from "@/lib/utils";
import { RoomPreview } from "./room-preview";

function Choice({
  selected,
  onSelect,
  title,
  description,
  testId,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  description: string;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-testid={testId}
      className={cn(
        "rounded-md border px-3 py-2 text-left transition-colors",
        selected ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-secondary",
      )}
    >
      <span className="block text-sm font-medium">{title}</span>
      <span className={cn("block text-xs", selected ? "text-primary-foreground/80" : "text-muted-foreground")}>{description}</span>
    </button>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1">
        <span className="font-semibold">
          {n}. {title}
        </span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </legend>
      {children}
    </fieldset>
  );
}

type Built =
  | { ok: true; template: RoomTemplate; preview: ReturnType<typeof newProjectDocument> }
  | { ok: false; error: string };

function buildNewProject(shape: RoomShape, sizes: Record<string, string>, layout: KitchenLayout): Built {
  const current = ROOM_SHAPES.find((s) => s.id === shape)!;
  const values: Record<string, unknown> = { type: shape };
  for (const f of current.fields) {
    const raw = (sizes[`${shape}.${f.key}`] ?? String(f.value)).trim();
    const v = Number(raw);
    if (raw === "" || !Number.isInteger(v)) return { ok: false, error: `${f.label}: введите целое число миллиметров` };
    values[f.key] = v;
  }
  const parsed = roomTemplateSchema.safeParse(values);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const field = current.fields.find((f) => f.key === issue.path[0]);
    return { ok: false, error: `${field?.label ?? "Размер"}: ${issue.message}` };
  }
  try {
    return { ok: true, template: parsed.data, preview: newProjectDocument(parsed.data, layout) };
  } catch (e) {
    if (e instanceof RangeError) return { ok: false, error: e.message };
    throw e;
  }
}

export function CreateProjectForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [shape, setShape] = useState<RoomShape>("rectangle");
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [layout, setLayout] = useState<KitchenLayout>("none");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = ROOM_SHAPES.find((s) => s.id === shape)!;

  // The same function the server uses, so the preview is what will be created.
  const built = buildNewProject(shape, sizes, layout);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!built.ok) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: name.trim() || "Новая кухня", template: built.template, kitchen: layout }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? `Ошибка ${res.status}`);
        return;
      }
      router.push(`/projects/${body.project.id}`);
    } catch {
      setError("Нет связи с сервером");
    } finally {
      setBusy(false);
    }
  }

  const gapTotal = built.ok ? built.preview.gaps.reduce((s, g) => s + g.length, 0) : 0;
  const counts = built.ok
    ? {
        base: built.preview.doc.items.filter((i) => i.kind === "base").length,
        wall: built.preview.doc.items.filter((i) => i.kind === "wall").length,
        appliance: built.preview.doc.items.filter((i) => i.kind === "appliance").length,
      }
    : null;

  return (
    <form onSubmit={submit} className="mt-6 grid gap-6 rounded-lg border bg-card p-4 sm:p-6" data-testid="create-project">
      <h2 className="text-lg font-semibold">Новый проект</h2>
      <div className="grid gap-1">
        <label htmlFor="project-name" className="text-xs text-muted-foreground">
          Название
        </label>
        <Input id="project-name" placeholder="Новая кухня" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,340px)]">
        <div className="grid content-start gap-6">
          <Step n={1} title="Комната" hint="Форма помещения и его внутренние размеры (от стены до стены), мм">
            <div className="grid gap-1.5 sm:grid-cols-3">
              {ROOM_SHAPES.map((s) => (
                <Choice
                  key={s.id}
                  selected={s.id === shape}
                  onSelect={() => setShape(s.id)}
                  title={s.name}
                  description={s.description}
                  testId={`room-shape-${s.id}`}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {current.fields.map((f) => {
                const key = `${shape}.${f.key}`;
                return (
                  <div key={key} className="grid content-end gap-1">
                    <label htmlFor={key} className="text-xs text-muted-foreground">
                      {f.label}
                    </label>
                    <Input
                      id={key}
                      inputMode="numeric"
                      value={sizes[key] ?? String(f.value)}
                      onChange={(e) => setSizes({ ...sizes, [key]: e.target.value })}
                    />
                  </div>
                );
              })}
            </div>
          </Step>

          <Step n={2} title="Кухонная мебель" hint="Как расставить шкафы. Это стартовый вариант: потом всё можно двигать, менять и удалять">
            <div className="grid gap-1.5 sm:grid-cols-3">
              {KITCHEN_LAYOUTS.map((id) => (
                <Choice
                  key={id}
                  selected={id === layout}
                  onSelect={() => setLayout(id)}
                  title={KITCHEN_LAYOUT_INFO[id].name}
                  description={KITCHEN_LAYOUT_INFO[id].description}
                  testId={`kitchen-layout-${id}`}
                />
              ))}
            </div>
          </Step>
        </div>

        <div className="grid content-start gap-2">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Предпросмотр</p>
          <div className="aspect-square rounded-md border bg-background p-2">
            {built.ok ? (
              <RoomPreview doc={built.preview.doc} />
            ) : (
              <p className="p-4 text-sm text-destructive" data-testid="new-project-error">
                {built.error}
              </p>
            )}
          </div>
          {counts && (
            <p className="text-xs text-muted-foreground" data-testid="new-project-summary">
              {layout === "none"
                ? "Пустая комната."
                : `Нижних шкафов: ${counts.base}, верхних: ${counts.wall}${counts.appliance ? ", холодильник" : ""}.`}{" "}
              Верхние шкафы на плане показаны пунктиром; тёмная линия — сторона фасада.
              {gapTotal > 0 && ` Не заполнено у стен: ${gapTotal} мм — закроете вставкой или шириной шкафов.`}
            </p>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div>
        <Button type="submit" disabled={busy || !built.ok} data-testid="create-project-submit">
          Создать и открыть
        </Button>
      </div>
    </form>
  );
}
