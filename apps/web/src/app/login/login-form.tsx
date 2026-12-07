"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { sendJson } from "@/components/json-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await sendJson("/api/auth/login", "POST", { email: f.get("email"), password: f.get("password") });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.replace("/projects");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 rounded-lg border bg-card p-6" data-testid="login-form">
      <label className="grid gap-1 text-sm">
        Почта
        <Input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="grid gap-1 text-sm">
        Пароль
        <Input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && (
        <p className="text-sm text-destructive" role="alert" data-testid="login-error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Вход…" : "Войти"}
      </Button>
      <p className="text-sm text-muted-foreground">
        Нет учётной записи?{" "}
        <Link href="/register" className="underline">
          Зарегистрировать компанию
        </Link>
        . Сотрудников добавляет владелец компании.
      </p>
    </form>
  );
}
