"use client";

import { useState, type FormEvent } from "react";
import { sendJson } from "@/components/json-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function PasswordForm({ minPassword }: { minPassword: number }) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    if (f.next !== f.repeat) return setStatus({ ok: false, text: "Пароли не совпадают" });
    const r = await sendJson("/api/account/password", "PUT", { current: f.current, next: f.next });
    if (!r.ok) return setStatus({ ok: false, text: r.error });
    form.reset();
    setStatus({ ok: true, text: "Пароль изменён. На других устройствах нужно войти заново." });
  }

  return (
    <form onSubmit={submit} className="grid max-w-sm gap-3" data-testid="password-form">
      <label className="grid gap-1 text-sm">
        Текущий пароль
        <Input name="current" type="password" autoComplete="current-password" required />
      </label>
      <label className="grid gap-1 text-sm">
        Новый пароль (не короче {minPassword} символов)
        <Input name="next" type="password" autoComplete="new-password" required minLength={minPassword} />
      </label>
      <label className="grid gap-1 text-sm">
        Новый пароль ещё раз
        <Input name="repeat" type="password" autoComplete="new-password" required minLength={minPassword} />
      </label>
      {status && (
        <p className={status.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"} role="status" data-testid="password-status">
          {status.text}
        </p>
      )}
      <Button type="submit" className="justify-self-start">
        Сменить пароль
      </Button>
    </form>
  );
}
