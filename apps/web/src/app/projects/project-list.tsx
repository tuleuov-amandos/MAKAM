"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface ApiBody {
  error?: string;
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
