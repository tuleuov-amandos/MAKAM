import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCatalogue, getProductionSettings } from "@/lib/catalog";
import { getActivePriceList } from "@/lib/prices";
import { getProject, HttpError } from "@/lib/projects";
import { CalculationView } from "./calculation-view";

export const metadata: Metadata = { title: "Расчёт — MAKAM Kitchen Studio" };

async function Content({ id }: { id: string }) {
  await connection();
  let data;
  try {
    data = await Promise.all([getProject(id), getCatalogue(), getProductionSettings(), getActivePriceList()]);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    return <p className="text-destructive">{e instanceof HttpError ? e.message : "Не удалось открыть проект"}</p>;
  }
  const [project, catalogue, settings, priceList] = data;
  return <CalculationView project={project} catalogue={catalogue} settings={settings} priceList={priceList} />;
}

export default function CalculationPage({ params }: PageProps<"/projects/[id]/calculation">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
        {params.then(({ id }) => (
          <>
            <Link href={`/projects/${id}`} className="text-sm text-muted-foreground hover:text-foreground print:hidden">
              ← К редактору
            </Link>
            <Content id={id} />
          </>
        ))}
      </Suspense>
    </main>
  );
}
