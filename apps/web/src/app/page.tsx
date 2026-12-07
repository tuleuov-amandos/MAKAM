import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { checkDatabase, type DatabaseStatus } from "@/lib/health";
import { cn } from "@/lib/utils";

const stages = [
  { id: 0, title: "Инфраструктура", text: "Next.js, PostgreSQL, Prisma, Vercel Preview, Docker, документация." },
  { id: 1, title: "2D-редактор", text: "Помещение, сетка, размещение шкафов мышкой, привязки, Undo/Redo, сохранение." },
  { id: 2, title: "3D и каталог", text: "Библиотека модулей, параметры шкафов, синхронная 3D-визуализация." },
  { id: 3, title: "Производственный расчёт", text: "Детали, ЛДСП/МДФ/ХДФ, кромка, фурнитура, спецификация." },
  { id: 4, title: "Раскрой и себестоимость", text: "Карты раскроя, отходы, прайсы, себестоимость и цена в KZT." },
  { id: 5, title: "Экспорт и SaaS", text: "PDF, Excel, CSV, PNG, JSON; компании, пользователи, роли." },
];

const CURRENT_STAGE = 5;

const dbLabels: Record<DatabaseStatus, { text: string; tone: string }> = {
  ok: { text: "подключена", tone: "bg-success" },
  not_configured: { text: "не подключена", tone: "bg-warning" },
  error: { text: "ошибка подключения", tone: "bg-destructive" },
};

async function DatabaseIndicator() {
  await connection();
  let status: DatabaseStatus;
  try {
    status = await checkDatabase(getDb());
  } catch {
    status = "error";
  }
  const label = dbLabels[status];
  return (
    <span className="inline-flex items-center gap-2" data-testid="db-status" data-status={status}>
      <span className={cn("size-2 rounded-full", label.tone)} />
      База данных: {label.text}
    </span>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-16 sm:py-24">
      <p className="text-sm font-medium uppercase tracking-[0.25em] text-accent">MAKAM</p>
      <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Kitchen Studio</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
        Онлайн-конструктор кухонной мебели: 2D-редактор, синхронная 3D-визуализация и
        производственный расчёт деталей, раскроя и себестоимости.
      </p>

      <div className="mt-8 rounded-lg border bg-card p-4 text-sm text-card-foreground">
        <p className="font-medium">Этапы 1–5 реализованы и проходят проверку владельцем.</p>
        <p className="mt-1 text-muted-foreground">
          Планировка, каталог шкафов и 3D, производственный расчёт, раскрой, себестоимость, экспорт; работа
          компаниями с ролями сотрудников.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/projects"
            className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            data-testid="open-projects"
          >
            Открыть проекты
          </Link>
          <Link href="/login" className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted">
            Войти
          </Link>
          <Link href="/register" className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted">
            Зарегистрировать компанию
          </Link>
        </div>
        <p className="mt-3 text-muted-foreground">
          <Suspense
            fallback={
              <span className="inline-flex items-center gap-2" data-testid="db-status-pending">
                <span className="size-2 rounded-full bg-muted-foreground/40" />
                База данных: проверка…
              </span>
            }
          >
            <DatabaseIndicator />
          </Suspense>
        </p>
      </div>

      <h2 className="mt-14 text-xl font-semibold">План разработки</h2>
      <ol className="mt-6 grid gap-3">
        {stages.map((s) => (
          <li
            key={s.id}
            className={cn(
              "flex gap-4 rounded-lg border p-4",
              s.id === CURRENT_STAGE ? "border-accent bg-card" : "",
            )}
          >
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                s.id === CURRENT_STAGE ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {s.id}
            </span>
            <div>
              <p className="font-medium">{s.title}</p>
              <p className="text-sm text-muted-foreground">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}
