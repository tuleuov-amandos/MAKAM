"use client";

import {
  boundsOf,
  migrateProjectDocument,
  moveItems,
  outerOutline,
  validateProject,
  type ProjectDocument,
} from "@makam/domain";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { download, fileName } from "@/lib/export-tables";
import { toProjectFile } from "@/lib/project-file";
import { cn } from "@/lib/utils";
import { downloadUrl, planPng, scenePng } from "./export-image";
import { MaterialsPanel, type ProductionData } from "./materials-panel";
import {
  hasSelectionCard,
  IssuesPanel,
  KitchenPanel,
  PalettePanel,
  PropertiesPanel,
  RoomPanel,
} from "./panels";
import { QuotePanel } from "./quote-panel";
import { Card, PANEL_TITLES, Rail, type PanelId } from "./rail";
import { clampScale, fitViewport, type Viewport } from "./viewport";
import { createEditorStore, selectedItemIds } from "./store";
import { VersionsPanel } from "./versions-panel";
import { PRODUCTION_DETAILS } from "@/lib/features";

// Konva needs the browser canvas: render the plan on the client only.
const PlanCanvas = dynamic(() => import("./plan-canvas"), {
  ssr: false,
  loading: () => (
    <p className="p-4 text-sm text-muted-foreground">Загрузка плана…</p>
  ),
});

// WebGL is browser-only too; the 3D bundle loads only when the 3D view is opened.
const Scene3D = dynamic(() => import("./scene-3d"), {
  ssr: false,
  loading: () => (
    <p className="p-4 text-sm text-muted-foreground">Загрузка 3D…</p>
  ),
});

type ViewMode = "plan" | "3d" | "split";
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: "plan", label: "План" },
  { id: "3d", label: "3D" },
  { id: "split", label: "План + 3D" },
];

export interface EditorProject {
  id: string;
  name: string;
  updatedAt: string;
  document: ProjectDocument;
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "error"; message: string };

/** Autosave delay after the last change. */
export const AUTOSAVE_DELAY_MS = 3000;

const ARROW_STEP = 10;
const ARROW_STEP_LARGE = 100;

function isTyping(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

const PANELS: readonly PanelId[] = [
  "modules",
  "kitchen",
  "room",
  "materials",
  "price",
  "issues",
  "versions",
  "help",
];

export function Editor({
  project,
  production,
}: {
  project: EditorProject;
  production: ProductionData | null;
}) {
  const [store] = useState(() => createEditorStore(project.document));
  const doc = useStore(store, (s) => s.doc);
  const dirty = useStore(store, (s) => s.doc !== s.savedDoc);
  const router = useRouter();
  const canUndo = useStore(store, (s) => s.past.length > 0);
  const canRedo = useStore(store, (s) => s.future.length > 0);

  const baseUpdatedAt = useRef(project.updatedAt);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [message, setMessage] = useState<string | null>(null);

  const [viewport, setViewport] = useState<Viewport>({
    scale: 0.2,
    x: 40,
    y: 40,
  });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("plan");
  const [panel, setPanel] = useState<PanelId | null>("modules");
  const selection = useStore(store, (s) => s.selection);
  const showSelection = hasSelectionCard(doc, selection);
  const fitted = useRef(false);
  const planRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const showPlan = viewMode !== "3d";

  const issues = useMemo(() => validateProject(doc), [doc]);
  const problemIds = useMemo(
    () =>
      new Set(
        issues
          .filter((i) => i.code !== "blocks_opening")
          .flatMap((i) => i.itemIds),
      ),
    [issues],
  );

  // A card opens or closes and the plan area changes size: keep the same point
  // in its centre instead of letting the drawing slide sideways.
  const lastSize = useRef(size);
  const onSizeChange = useCallback(
    (next: { width: number; height: number }) => {
      const prev = lastSize.current;
      lastSize.current = next;
      if (fitted.current && prev.width > 0) {
        setViewport((v) => ({
          ...v,
          x: v.x + (next.width - prev.width) / 2,
          y: v.y + (next.height - prev.height) / 2,
        }));
      }
      setSize(next);
    },
    [],
  );

  const fit = useCallback(() => {
    if (size.width === 0) return;
    setViewport(
      fitViewport(
        boundsOf(outerOutline(store.getState().doc.room)),
        size.width,
        size.height,
      ),
    );
  }, [size, store]);

  // The plan area changes size with the view mode: fit the plan again.
  useEffect(() => {
    fitted.current = false;
  }, [viewMode]);

  useEffect(() => {
    if (!fitted.current && size.width > 0) {
      fitted.current = true;
      fit();
    }
  }, [size, fit]);

  const zoomBy = useCallback(
    (factor: number) => {
      setViewport((v) => {
        const scale = clampScale(v.scale * factor);
        const cx = size.width / 2;
        const cy = size.height / 2;
        return {
          scale,
          x: cx - ((cx - v.x) / v.scale) * scale,
          y: cy - ((cy - v.y) / v.scale) * scale,
        };
      });
    },
    [size],
  );

  const save = useCallback(async (): Promise<boolean> => {
    const current = store.getState().doc;
    setSaveState({ kind: "saving" });
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          document: current,
          baseUpdatedAt: baseUpdatedAt.current,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveState({
          kind: "error",
          message: body.error ?? `Ошибка сохранения (${res.status})`,
        });
        return false;
      }
      baseUpdatedAt.current = body.project.updatedAt;
      store.getState().markSaved(current);
      setSaveState({ kind: "idle" });
      return true;
    } catch {
      setSaveState({
        kind: "error",
        message: "Нет связи с сервером. Изменения не сохранены.",
      });
      return false;
    }
  }, [project.id, store]);

  // Keyboard shortcuts.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "s") {
        e.preventDefault();
        void save();
        return;
      }
      if (isTyping(e.target)) return;
      const s = store.getState();
      const ids = selectedItemIds(s.selection);
      if (e.code === "Space") {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      if (mod && key === "z") {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
      } else if (mod && key === "y") {
        e.preventDefault();
        s.redo();
      } else if (mod && key === "c") {
        s.copy();
      } else if (mod && key === "v") {
        s.paste();
      } else if (mod && key === "d") {
        e.preventDefault();
        s.duplicate();
      } else if (mod && key === "a") {
        e.preventDefault();
        s.select({ type: "items", ids: s.doc.items.map((i) => i.id) });
      } else if (key === "delete" || key === "backspace") {
        e.preventDefault();
        s.deleteSelection();
      } else if (key === "escape") {
        s.select({ type: "none" });
      } else if (key === "r" && !mod) {
        s.rotateSelection(e.shiftKey ? -90 : 90);
      } else if (key.startsWith("arrow") && ids.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? ARROW_STEP_LARGE : ARROW_STEP;
        const dx =
          key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        s.apply((d) => moveItems(d, ids, dx, dy));
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") setSpacePressed(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [store, save]);

  // Warn before leaving with unsaved changes.
  // Autosave a few seconds after the last change. After an error (e.g. the
  // project was changed in another window) it waits for a manual save.
  useEffect(() => {
    if (!dirty || saveState.kind !== "idle") return;
    const t = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(t);
  }, [doc, dirty, saveState.kind, save]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(t);
  }, [message]);

  const status =
    saveState.kind === "saving"
      ? "Сохранение…"
      : saveState.kind === "error"
        ? saveState.message
        : dirty
          ? "Есть несохранённые изменения"
          : "Сохранено";

  function runExport(id: "png-plan" | "png-3d" | "json") {
    if (id === "json") {
      download(
        toProjectFile(project.name, store.getState().doc),
        fileName(project.name, "json"),
        "application/json",
      );
      return;
    }
    const view = id === "png-plan" ? "plan" : "3d";
    const root = view === "plan" ? planRef.current : sceneRef.current;
    const url = root && (view === "plan" ? planPng(root) : scenePng(root));
    if (!url) {
      setMessage("Вид ещё не загружен");
      return;
    }
    downloadUrl(
      url,
      fileName(`${project.name} — ${view === "plan" ? "план" : "3D"}`, "png"),
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Link
          href="/projects"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Проекты
        </Link>
        <h1
          className="max-w-[16rem] truncate font-semibold"
          title={project.name}
        >
          {project.name}
        </h1>
        <span
          className={cn(
            "text-xs",
            saveState.kind === "error"
              ? "text-destructive"
              : "text-muted-foreground",
          )}
          data-testid="save-status"
        >
          {status}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <div
            className="flex rounded-md border p-0.5"
            role="group"
            aria-label="Вид"
          >
            {VIEW_MODES.map((m) => (
              <Button
                key={m.id}
                variant={viewMode === m.id ? "default" : "ghost"}
                size="sm"
                className="h-7"
                aria-pressed={viewMode === m.id}
                onClick={() => setViewMode(m.id)}
                data-testid={`view-${m.id}`}
              >
                {m.label}
              </Button>
            ))}
          </div>
          <span className="mx-1 h-5 w-px bg-border" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => store.getState().undo()}
            disabled={!canUndo}
            title="Ctrl+Z"
          >
            Отменить
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => store.getState().redo()}
            disabled={!canRedo}
            title="Ctrl+Shift+Z"
          >
            Повторить
          </Button>
          {showPlan && (
            <>
              <span className="mx-1 h-5 w-px bg-border" />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => zoomBy(1 / 1.25)}
                title="Уменьшить"
                aria-label="Уменьшить"
              >
                −
              </Button>
              <span
                className="w-12 text-center text-xs tabular-nums text-muted-foreground"
                title="Масштаб, пикселей на метр"
              >
                {Math.round(viewport.scale * 1000)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => zoomBy(1.25)}
                title="Увеличить"
                aria-label="Увеличить"
              >
                +
              </Button>
              <Button variant="ghost" size="sm" onClick={fit}>
                Вписать
              </Button>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-border" />
          {PRODUCTION_DETAILS && (
            <Button
              size="sm"
              variant="outline"
              title="Детали, кромка и фурнитура по параметрам производства"
              data-testid="open-calculation"
              onClick={async () => {
                // Save first, so the calculation sees the current design.
                if (dirty && !(await save())) return;
                router.push(`/projects/${project.id}/calculation`);
              }}
            >
              Расчёт
            </Button>
          )}
          <details className="relative" data-testid="export-menu">
            <summary className="flex h-8 cursor-pointer list-none items-center rounded-md border px-3 text-sm hover:bg-accent">
              Экспорт
            </summary>
            <div className="absolute right-0 z-20 mt-1 grid w-48 gap-0.5 rounded-md border bg-card p-1 text-sm shadow-md">
              {[
                showPlan && { id: "png-plan" as const, label: "PNG — план" },
                viewMode !== "plan" && {
                  id: "png-3d" as const,
                  label: "PNG — 3D",
                },
                { id: "json" as const, label: "JSON — файл проекта" },
              ]
                .filter((x) => !!x)
                .map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    className="rounded px-2 py-1.5 text-left hover:bg-accent"
                    data-testid={`export-${x.id}`}
                    onClick={(e) => {
                      runExport(x.id);
                      e.currentTarget
                        .closest("details")
                        ?.removeAttribute("open");
                    }}
                  >
                    {x.label}
                  </button>
                ))}
            </div>
          </details>
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={saveState.kind === "saving"}
            title="Ctrl+S"
            data-testid="save"
          >
            Сохранить
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Rail
          panels={PANELS}
          open={panel}
          onToggle={(id) => setPanel((p) => (p === id ? null : id))}
          badges={
            issues.length > 0
              ? { issues: { text: String(issues.length), tone: "error" } }
              : {}
          }
        />
        {panel && (
          <Card
            title={PANEL_TITLES[panel]}
            onClose={() => setPanel(null)}
            closeLabel="Закрыть панель"
            className="order-2 max-h-[40vh] border-t md:max-h-none md:w-80 md:shrink-0 md:border-t-0 md:border-r"
            testId={`panel-${panel}`}
          >
            {panel === "modules" && (
              <PalettePanel store={store} onMessage={setMessage} />
            )}
            {panel === "kitchen" && <KitchenPanel store={store} />}
            {panel === "room" && <RoomPanel store={store} />}
            {panel === "materials" &&
              (production ? (
                <MaterialsPanel
                  store={store}
                  projectName={project.name}
                  data={production}
                  onMessage={setMessage}
                />
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  Данные производства недоступны.
                </p>
              ))}
            {panel === "price" && (
              <QuotePanel
                store={store}
                tariff={production?.priceList?.prices.kitchenTariff ?? null}
              />
            )}
            {panel === "issues" && (
              <IssuesPanel issues={issues} store={store} />
            )}
            {panel === "versions" && (
              <VersionsPanel
                projectId={project.id}
                dirty={dirty}
                save={save}
                onRestored={(p) => {
                  baseUpdatedAt.current = p.updatedAt;
                  store.getState().reset(migrateProjectDocument(p.document));
                  setMessage("Версия восстановлена");
                }}
              />
            )}
            {panel === "help" && <Help />}
          </Card>
        )}
        <main
          className={cn(
            "relative order-1 flex min-h-[45vh] min-w-0 flex-1 overflow-hidden md:order-3 md:min-h-0",
            viewMode === "split" ? "flex-col lg:flex-row" : "",
          )}
        >
          {showPlan && (
            <div className="relative min-h-0 min-w-0 flex-1" ref={planRef}>
              <PlanCanvas
                store={store}
                viewport={viewport}
                onViewportChange={setViewport}
                onSizeChange={onSizeChange}
                problemIds={problemIds}
                spacePressed={spacePressed}
              />
            </div>
          )}
          {viewMode !== "plan" && (
            <div
              ref={sceneRef}
              className={cn(
                "relative min-h-0 min-w-0 flex-1",
                viewMode === "split"
                  ? "border-t lg:border-t-0 lg:border-l"
                  : "",
              )}
            >
              <Scene3D store={store} problemIds={problemIds} />
            </div>
          )}
          <button
            type="button"
            onClick={() => setPanel("issues")}
            data-testid="issues-chip"
            className={cn(
              "absolute bottom-3 left-3 rounded-full border bg-card/95 px-3 py-1 text-xs shadow-sm hover:bg-secondary",
              issues.length > 0 ? "text-destructive" : "text-success",
            )}
          >
            {issues.length > 0
              ? `● Проблем: ${issues.length}`
              : "✓ Проблем нет"}
          </button>
          {showSelection && (
            <Card
              title="Свойства"
              onClose={() => store.getState().select({ type: "none" })}
              closeLabel="Снять выбор"
              className="absolute inset-x-2 bottom-2 z-10 max-h-[40%] overflow-hidden rounded-lg border shadow-lg md:inset-x-auto md:top-12 md:right-2 md:max-h-none md:w-80"
              testId="selection-card"
            >
              <PropertiesPanel store={store} />
            </Card>
          )}
          {message && (
            <div
              className="absolute top-3 left-1/2 -translate-x-1/2 rounded-md border bg-card px-3 py-2 text-sm shadow"
              role="status"
            >
              {message}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function Help() {
  return (
    <div className="p-4 text-sm text-muted-foreground">
      <p className="mb-2">
        Слева — инструменты: каждый открывает свою панель, повторное нажатие
        закрывает её. Свойства выбранного появляются справа.
      </p>
      <ul className="grid gap-1">
        <li>
          Колесо — масштаб, Пробел/средняя кнопка + перетаскивание — сдвиг плана
        </li>
        <li>Рамка мышью, Shift+клик — выбор нескольких</li>
        <li>R / Shift+R — поворот на 90°</li>
        <li>Стрелки — сдвиг на 10 мм (Shift — 100 мм)</li>
        <li>Ctrl+C / Ctrl+V / Ctrl+D — копировать, вставить, дублировать</li>
        <li>Ctrl+Z / Ctrl+Shift+Z — отменить, повторить</li>
        <li>Delete — удалить, Esc — снять выбор, Ctrl+S — сохранить</li>
      </ul>
    </div>
  );
}
