"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Section } from "./fields";

export interface VersionSummary {
  versionNumber: number;
  label: string | null;
  createdAt: string;
}

const dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" });

/**
 * Saved versions of the project. A version is a copy of the last SAVED
 * document, so the editor saves first when there are unsaved changes.
 */
export function VersionsPanel({
  projectId,
  dirty,
  save,
  onRestored,
}: {
  projectId: string;
  dirty: boolean;
  save: () => Promise<boolean>;
  onRestored: (project: { updatedAt: string; document: unknown }) => void;
}) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function call<T>(url: string, init?: RequestInit): Promise<T | null> {
    setError(null);
    const res = await fetch(url, { ...init, headers: { "content-type": "application/json" } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error ?? `Ошибка ${res.status}`);
      return null;
    }
    return body as T;
  }

  async function load() {
    const r = await call<{ versions: VersionSummary[] }>(`/api/projects/${projectId}/versions`);
    if (r) setVersions(r.versions);
  }

  async function create() {
    setBusy(true);
    try {
      if (dirty && !(await save())) return;
      const r = await call(`/api/projects/${projectId}/versions`, {
        method: "POST",
        body: JSON.stringify({ label: label.trim() || null }),
      });
      if (r) {
        setLabel("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function restore(n: number) {
    const warning = dirty ? "\n\nНесохранённые изменения будут потеряны." : "";
    if (!window.confirm(`Восстановить версию ${n}? Текущее сохранённое состояние будет сохранено как новая версия.${warning}`)) return;
    setBusy(true);
    try {
      const r = await call<{ project: { updatedAt: string; document: unknown } }>(
        `/api/projects/${projectId}/versions/${n}/restore`,
        { method: "POST" },
      );
      if (r) {
        onRestored(r.project);
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Версии">
      {versions === null ? (
        <Button variant="outline" size="sm" onClick={load}>
          Показать версии
        </Button>
      ) : (
        <>
          <div className="flex gap-1.5">
            <Input placeholder="Название версии" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
            <Button size="sm" className="h-8" onClick={create} disabled={busy}>
              Сохранить
            </Button>
          </div>
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Версий пока нет.</p>
          ) : (
            <ul className="grid max-h-60 gap-1 overflow-y-auto text-sm">
              {versions.map((v) => (
                <li key={v.versionNumber} className="flex items-center justify-between gap-2 rounded-md px-1 py-0.5 hover:bg-secondary">
                  <span className="min-w-0">
                    <span className="font-medium tabular-nums">#{v.versionNumber}</span>{" "}
                    <span className="truncate">{v.label ?? "без названия"}</span>
                    <span className="block text-xs text-muted-foreground">{dateFormat.format(new Date(v.createdAt))}</span>
                  </span>
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => restore(v.versionNumber)}>
                    Восстановить
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </Section>
  );
}
