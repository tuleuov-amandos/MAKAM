"use client";

import { useId, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * Number input that commits on Enter or blur (not on every keystroke, so one
 * edit is one undo step). `onCommit` returns an error message or null.
 */
export function NumberField({
  label,
  value,
  onCommit,
  suffix = "мм",
  step = 1,
  testId,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => string | null;
  suffix?: string;
  step?: number;
  testId?: string;
}) {
  const id = useId();
  const shown = String(Math.round(value * 10) / 10);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = draft ?? shown;

  function commit() {
    if (draft === null) return;
    const v = Number(draft.replace(",", ".").replace(/\s/g, ""));
    if (draft.trim() === "" || !Number.isFinite(v)) {
      setError("Введите число");
      return;
    }
    const problem = v === value ? null : onCommit(v);
    setError(problem);
    if (!problem) setDraft(null);
  }

  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <Input
          id={id}
          inputMode="decimal"
          value={text}
          step={step}
          aria-invalid={error ? true : undefined}
          data-testid={testId}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setDraft(null);
              setError(null);
            }
          }}
        />
        {suffix && <span className="w-6 text-xs text-muted-foreground">{suffix}</span>}
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function TextField({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => string | null;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    const problem = draft === value ? null : onCommit(draft);
    setError(problem);
    if (!problem) setDraft(null);
  }

  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        value={draft ?? value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    // grid-cols-1 = minmax(0, 1fr): long, non-wrapping content (buttons) must not
    // widen the column past the sidebar, or the sidebar scrolls sideways.
    <section className={cn("grid grid-cols-1 gap-3 border-b p-4", className)}>
      <h2 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

/** Runs a document change and turns a RangeError into a message for a field. */
export function tryChange(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof RangeError) return e.message;
    throw e;
  }
}

/** Labelled native select; native so it works with keyboard and on touch screens. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        className="h-8 min-w-0 rounded-md border bg-card px-2 text-sm"
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
