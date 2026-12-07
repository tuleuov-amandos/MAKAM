import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { requirePageUser } from "@/lib/auth";
import { PASSWORD_MIN_LENGTH } from "@/lib/password";
import { listUsers } from "@/lib/users";
import { TeamEditor } from "./team-editor";

export const metadata: Metadata = { title: "Сотрудники — MAKAM Kitchen Studio" };

async function Content() {
  await connection();
  const user = await requirePageUser();
  if (user.role !== "OWNER") {
    return <p className="mt-6 text-sm text-destructive" data-testid="team-forbidden">Сотрудниками управляет владелец компании.</p>;
  }
  return <TeamEditor initial={await listUsers(user.companyId)} selfId={user.id} minPassword={PASSWORD_MIN_LENGTH} />;
}

export default function TeamPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">
        ← Проекты
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Сотрудники</h1>
      <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Загрузка…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
