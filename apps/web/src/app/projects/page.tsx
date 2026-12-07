import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserBar } from "@/components/user-bar";
import { requirePageUser } from "@/lib/auth";
import { listProjects } from "@/lib/projects";
import { CreateProjectForm } from "./create-project-form";
import { ImportProject } from "./import-project";
import { ProjectRow } from "./project-list";

export const metadata: Metadata = { title: "Проекты — MAKAM Kitchen Studio" };

async function Projects() {
  await connection();
  const user = await requirePageUser();
  let projects;
  try {
    projects = await listProjects(user.companyId);
  } catch {
    return (
      <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive" data-testid="projects-error">
        Не удалось загрузить проекты: база данных недоступна.
      </p>
    );
  }
  if (projects.length === 0) {
    return <p className="text-sm text-muted-foreground" data-testid="projects-empty">Проектов пока нет. Создайте первый.</p>;
  }
  return (
    <ul className="grid gap-2" data-testid="projects">
      {projects.map((p) => (
        <ProjectRow key={p.id} project={p} />
      ))}
    </ul>
  );
}

export default function ProjectsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
          ← MAKAM Kitchen Studio
        </Link>
        <UserBar />
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Проекты</h1>
        <Link href="/production" className="text-sm underline" data-testid="link-production">
          Производство: материалы, фурнитура, параметры
        </Link>
      </div>
      <CreateProjectForm />
      <div className="mt-10 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Мои проекты</h2>
        <ImportProject />
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Загрузка…</p>}>
        <Projects />
      </Suspense>
    </main>
  );
}
