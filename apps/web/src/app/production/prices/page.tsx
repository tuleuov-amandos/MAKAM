import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserBar } from "@/components/user-bar";
import { requirePageUser } from "@/lib/auth";
import { getCatalogue, getProductionSettings } from "@/lib/catalog";
import { canEditProduction } from "@/lib/roles";
import { listPriceLists } from "@/lib/prices";
import { PricesEditor } from "./prices-editor";

export const metadata: Metadata = { title: "Прайс — MAKAM Kitchen Studio" };

async function Content() {
  await connection();
  const user = await requirePageUser();
  let data;
  try {
    data = await Promise.all([listPriceLists(user.companyId), getCatalogue(user.companyId), getProductionSettings(user.companyId)]);
  } catch {
    return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">База данных недоступна.</p>;
  }
  const [lists, catalogue, settings] = data;
  const slides = (settings as { drawer?: { slideLengths?: unknown }; hardware?: { slide?: unknown } } | null) ?? null;
  const slideLengths = Array.isArray(slides?.drawer?.slideLengths) ? (slides.drawer.slideLengths as number[]) : [];
  const slideId = typeof slides?.hardware?.slide === "string" ? slides.hardware.slide : null;
  return (
    <>
      {!canEditProduction(user.role) && (
        <p className="mt-6 rounded-lg border bg-muted/40 p-3 text-sm" data-testid="read-only">
          Только просмотр: изменять может технолог или владелец компании.
        </p>
      )}
      <PricesEditor initialLists={lists} catalogue={catalogue} slideId={slideId} slideLengths={slideLengths} />
    </>
  );
}

export default function PricesPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/production" className="text-sm text-muted-foreground hover:text-foreground">
          ← Производство
        </Link>
        <UserBar />
      </div>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Прайс</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Цены в тенге (целые): материалы, кромка, фурнитура и коэффициент (работы, услуги, доставка), а также тарифы
        Makam для быстрой цены кухни по погонным метрам. Проекты считаются по активному прайсу; позиции без цены
        показываются отдельно и не считаются нулём.
      </p>
      <Suspense fallback={<p className="mt-6 text-sm text-muted-foreground">Загрузка…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
