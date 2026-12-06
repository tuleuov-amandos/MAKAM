"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Template = "rectangle" | "l" | "u";

const TEMPLATES: { id: Template; name: string; fields: { key: string; label: string; value: number }[] }[] = [
  {
    id: "rectangle",
    name: "Прямоугольная",
    fields: [
      { key: "width", label: "Ширина", value: 3000 },
      { key: "depth", label: "Глубина", value: 2500 },
    ],
  },
  {
    id: "l",
    name: "Г-образная",
    fields: [
      { key: "width", label: "Ширина", value: 4000 },
      { key: "depth", label: "Глубина", value: 3000 },
      { key: "cutWidth", label: "Вырез по ширине", value: 1500 },
      { key: "cutDepth", label: "Вырез по глубине", value: 1000 },
    ],
  },
  {
    id: "u",
    name: "П-образная",
    fields: [
      { key: "width", label: "Ширина", value: 4000 },
      { key: "depth", label: "Глубина", value: 3000 },
      { key: "notchOffset", label: "Отступ ниши", value: 1200 },
      { key: "notchWidth", label: "Ширина ниши", value: 1600 },
      { key: "notchDepth", label: "Глубина ниши", value: 800 },
    ],
  },
];

interface ApiBody {
  error?: string;
  project?: { id: string };
}

type ApiResult = { ok: true; body: ApiBody } | { ok: false; error: string };

async function request(url: string, init: RequestInit): Promise<ApiResult> {
  try {
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
    const body: ApiBody = res.status === 204 ? {} : await res.json().catch(() => ({}));
    return res.ok ? { ok: true, body } : { ok: false, error: body.error ?? `Ошибка ${res.status}` };
  } catch {
    return { ok: false, error: "Нет связи с сервером" };
  }
}

export function CreateProjectForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<Template>("rectangle");
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = TEMPLATES.find((t) => t.id === template)!;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const values: Record<string, number> = {};
    for (const f of current.fields) {
      const v = Number(sizes[`${template}.${f.key}`] ?? f.value);
      if (!Number.isInteger(v)) {
        setError(`${f.label}: введите целое число миллиметров`);
        return;
      }
      values[f.key] = v;
    }
    setBusy(true);
    const r = await request("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name: name.trim() || "Новая кухня", template: { type: template, ...values } }),
    });
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    router.push(`/projects/${r.body.project!.id}`);
  }

  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 rounded-lg border bg-card p-4" data-testid="create-project">
      <h2 className="font-semibold">Новый проект</h2>
      <div className="grid gap-1">
        <label htmlFor="project-name" className="text-xs text-muted-foreground">
          Название
        </label>
        <Input id="project-name" placeholder="Новая кухня" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-xs text-muted-foreground">Форма помещения (внутренние размеры, мм)</legend>
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATES.map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={t.id === template ? "default" : "outline"}
              onClick={() => setTemplate(t.id)}
              aria-pressed={t.id === template}
            >
              {t.name}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {current.fields.map((f) => {
            const key = `${template}.${f.key}`;
            return (
              <div key={key} className="grid gap-1">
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
      </fieldset>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div>
        <Button type="submit" disabled={busy} data-testid="create-project-submit">
          Создать и открыть
        </Button>
      </div>
    </form>
  );
}

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });

export function ProjectRow({ project }: { project: { id: string; name: string; updatedAt: string } }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function act(fn: () => Promise<ApiResult>) {
    setError(null);
    const r = await fn();
    if (!r.ok) setError(r.error);
    else router.refresh();
  }

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <div className="min-w-0 flex-1">
        <Link href={`/projects/${project.id}`} className="font-medium hover:underline">
          {project.name}
        </Link>
        <p className="text-xs text-muted-foreground">Изменён {dateFormat.format(new Date(project.updatedAt))}</p>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          const name = window.prompt("Новое название проекта", project.name);
          if (name && name.trim() && name !== project.name) {
            void act(() => request(`/api/projects/${project.id}`, { method: "PATCH", body: JSON.stringify({ name }) }));
          }
        }}
      >
        Переименовать
      </Button>
      <Button variant="ghost" size="sm" onClick={() => act(() => request(`/api/projects/${project.id}/duplicate`, { method: "POST" }))}>
        Копировать
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive"
        onClick={() => {
          if (window.confirm(`Удалить проект «${project.name}» вместе со всеми версиями? Это действие нельзя отменить.`)) {
            void act(() => request(`/api/projects/${project.id}`, { method: "DELETE" }));
          }
        }}
      >
        Удалить
      </Button>
    </li>
  );
}
