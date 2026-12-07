import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserBar } from "@/components/user-bar";
import { requirePageUser } from "@/lib/auth";
import { getProductionSettings, listCatalogue } from "@/lib/catalog";
import { PRODUCTION_DETAILS } from "@/lib/features";
import { canEditProduction } from "@/lib/roles";
import { ProductionEditor, type Entry } from "./production-editor";

export const metadata: Metadata = { title: "Производство — MAKAM Kitchen Studio" };

async function Content() {
  await connection();
  const user = await requirePageUser();
  const c = user.companyId;
  let data;
  try {
    data = await Promise.all([listCatalogue(c, "materials"), listCatalogue(c, "edge-bands"), listCatalogue(c, "hardware"), getProductionSettings(c)]);
  } catch {
    return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">База данных недоступна.</p>;
  }
  const [materials, edgeBands, hardware, settings] = data;
  return (
    <>
      {!canEditProduction(user.role) && (
        <p className="mt-6 rounded-lg border bg-muted/40 p-3 text-sm" data-testid="read-only">
          Только просмотр: изменять может технолог или владелец компании.
        </p>
      )}
      <ProductionEditor
      initial={{ materials, "edge-bands": edgeBands, hardware } as unknown as Record<"materials" | "edge-bands" | "hardware", Entry[]>}
      initialSettings={settings}
      />
    </>
  );
}

export default function ProductionPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">
          ← Проекты
        </Link>
        <UserBar />
      </div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Производство</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        {PRODUCTION_DETAILS
          ? "Материалы, кромка, фурнитура и правила сборки вашего цеха. Расчёт деталей проекта использует только эти данные: в приложении нет заранее заданных толщин, зазоров и правил — их вводит технолог."
          : "Листовые материалы (ЛДСП, МДФ, ХДФ, фанера) с размерами листа. Цены — на странице «Прайс»."}
      </p>
      <Link href="/production/prices" className="mt-2 inline-block text-sm underline" data-testid="link-prices">
        {PRODUCTION_DETAILS ? "Прайс: цены материалов, кромки, фурнитуры и услуг →" : "Прайс: цены материалов и коэффициент →"}
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Загрузка…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
