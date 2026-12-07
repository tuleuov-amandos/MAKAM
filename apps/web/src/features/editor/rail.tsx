"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type PanelId = "modules" | "kitchen" | "room" | "materials" | "price" | "issues" | "versions" | "help";

/** Simple stroke icons (24 × 24), drawn here to avoid an icon dependency. */
const ICONS: Record<PanelId, ReactNode> = {
  modules: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <rect x="13" y="3" width="8" height="8" rx="1" />
      <rect x="3" y="13" width="8" height="8" rx="1" />
      <path d="M17 13v8M13 17h8" />
    </>
  ),
  kitchen: (
    <>
      <path d="M2 9h20" />
      <rect x="3" y="9" width="18" height="11" rx="1" />
      <path d="M12 9v11M9 13v3M15 13v3" />
      <rect x="4" y="3" width="16" height="3" rx="1" />
    </>
  ),
  room: (
    <>
      <path d="M3 3h18v18H3z" />
      <path d="M3 9h4M10 3v4M21 15h-5" />
    </>
  ),
  materials: (
    <>
      <path d="M12 3 2 8l10 5 10-5-10-5z" />
      <path d="m2 13 10 5 10-5M2 17.5l10 5 10-5" />
    </>
  ),
  price: (
    <>
      <path d="M6 5h12M6 9h12M12 9v11" />
    </>
  ),
  issues: (
    <>
      <path d="M12 3 2 20h20L12 3z" />
      <path d="M12 10v4M12 17v.5" />
    </>
  ),
  versions: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17v.5" />
    </>
  ),
};

export const PANEL_TITLES: Record<PanelId, string> = {
  modules: "Модули",
  kitchen: "Кухня",
  room: "Комната",
  materials: "Материалы",
  price: "Цена",
  issues: "Проверки",
  versions: "Версии",
  help: "Справка",
};

export function Icon({ id, className }: { id: PanelId; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-5", className)}
      aria-hidden
    >
      {ICONS[id]}
    </svg>
  );
}

/**
 * Vertical bar of tools with captions (a row at the bottom on phones). A tool
 * opens its card next to the plan; pressing it again closes the card.
 */
export function Rail({
  panels,
  open,
  onToggle,
  badges,
}: {
  panels: readonly PanelId[];
  open: PanelId | null;
  onToggle: (id: PanelId) => void;
  badges: Partial<Record<PanelId, { text: string; tone: "error" | "ok" }>>;
}) {
  return (
    <nav
      aria-label="Инструменты"
      className="order-4 flex shrink-0 overflow-x-auto border-t bg-card md:order-1 md:w-[76px] md:flex-col md:overflow-x-visible md:overflow-y-auto md:border-t-0 md:border-r"
    >
      {panels.map((id) => {
        const badge = badges[id];
        return (
          <button
            key={id}
            type="button"
            aria-pressed={open === id}
            data-testid={`rail-${id}`}
            onClick={() => onToggle(id)}
            className={cn(
              "relative grid min-w-[68px] shrink-0 justify-items-center gap-0.5 px-1 py-2 text-[11px] leading-tight text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground",
              open === id && "bg-secondary text-foreground",
            )}
          >
            {open === id && <span className="absolute inset-y-1 left-0 hidden w-0.5 rounded bg-primary md:block" aria-hidden />}
            <Icon id={id} />
            {PANEL_TITLES[id]}
            {badge && (
              <span
                className={cn(
                  "absolute top-1 right-2 min-w-4 rounded-full px-1 text-[10px] leading-4 font-semibold text-white",
                  badge.tone === "error" ? "bg-destructive" : "bg-success",
                )}
              >
                {badge.text}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

/** A card next to the plan: title, close button, scrolling content. */
export function Card({
  title,
  onClose,
  closeLabel,
  className,
  testId,
  children,
}: {
  title: string;
  onClose: () => void;
  closeLabel: string;
  className?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <aside className={cn("flex min-h-0 flex-col bg-card", className)} data-testid={testId}>
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <h2 className="flex-1 font-semibold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          title={closeLabel}
          className="grid size-7 place-items-center rounded-md text-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          ×
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </aside>
  );
}
