"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { sendJson } from "@/components/json-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RegisterForm({ minPassword }: { minPassword: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (f.password !== f.repeat) return setError("Пароли не совпадают");
    setBusy(true);
    setError(null);
    const r = await sendJson("/api/auth/register", "POST", { companyName: f.companyName, name: f.name, email: f.email, password: f.password });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.replace("/projects");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 rounded-lg border bg-card p-6" data-testid="register-form">
      <label className="grid gap-1 text-sm">
        Компания
        <Input name="companyName" required maxLength={120} />
      </label>
      <label className="grid gap-1 text-sm">
        Ваше имя
        <Input name="name" autoComplete="name" required maxLength={120} />
      </label>
      <label className="grid gap-1 text-sm">
        Почта
        <Input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="grid gap-1 text-sm">
        Пароль (не короче {minPassword} символов)
        <Input name="password" type="password" autoComplete="new-password" required minLength={minPassword} />
      </label>
      <label className="grid gap-1 text-sm">
        Пароль ещё раз
        <Input name="repeat" type="password" autoComplete="new-password" required minLength={minPassword} />
      </label>
      {error && (
        <p className="text-sm text-destructive" role="alert" data-testid="register-error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Регистрация…" : "Зарегистрировать"}
      </Button>
      <p className="text-sm text-muted-foreground">
        Вы станете владельцем компании и сможете добавить технологов и дизайнеров.{" "}
        <Link href="/login" className="underline">
          Уже есть учётная запись
        </Link>
      </p>
    </form>
  );
}
