import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getProductionSettings, listCatalogue } from "@/lib/catalog";
import { ProductionEditor, type Entry } from "./production-editor";

export const metadata: Metadata = { title: "Производство — MAKAM Kitchen Studio" };

async function Content() {
  await connection();
  let data;
  try {
    data = await Promise.all([listCatalogue("materials"), listCatalogue("edge-bands"), listCatalogue("hardware"), getProductionSettings()]);
  } catch {
    return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">База данных недоступна.</p>;
  }
  const [materials, edgeBands, hardware, settings] = data;
  return (
    <ProductionEditor
      initial={{ materials, "edge-bands": edgeBands, hardware } as unknown as Record<"materials" | "edge-bands" | "hardware", Entry[]>}
      initialSettings={settings}
    />
  );
}

export default function ProductionPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">
        ← Проекты
      </Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Производство</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Материалы, кромка, фурнитура и правила сборки вашего цеха. Расчёт деталей проекта использует только эти
        данные: в приложении нет заранее заданных толщин, зазоров и правил — их вводит технолог.
      </p>
      <Link href="/production/prices" className="mt-2 inline-block text-sm underline" data-testid="link-prices">
        Прайс: цены материалов, кромки, фурнитуры и услуг →
      </Link>
      <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Загрузка…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
