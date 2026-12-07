import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LogoutButton } from "@/components/logout-button";
import { requirePageUser } from "@/lib/auth";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";
import { ROLE_LABELS } from "@/lib/roles";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Профиль — MAKAM Kitchen Studio" };

async function Content() {
  await connection();
  const user = await requirePageUser();
  return (
    <>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm" data-testid="account">
        <dt className="text-muted-foreground">Имя</dt>
        <dd>{user.name}</dd>
        <dt className="text-muted-foreground">Почта</dt>
        <dd>{user.email}</dd>
        <dt className="text-muted-foreground">Компания</dt>
        <dd>{user.companyName}</dd>
        <dt className="text-muted-foreground">Роль</dt>
        <dd>{ROLE_LABELS[user.role]}</dd>
      </dl>
      <h2 className="mt-8 mb-3 text-lg font-semibold">Пароль</h2>
      <PasswordForm minPassword={PASSWORD_MIN_LENGTH} />
      <p className="mt-8 text-sm">
        <LogoutButton />
      </p>
    </>
  );
}

export default function AccountPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">
        ← Проекты
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Профиль</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Загрузка…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
