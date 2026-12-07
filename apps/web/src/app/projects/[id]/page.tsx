import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Editor } from "@/features/editor/editor";
import { requirePageUser } from "@/lib/auth";
import { getProject, HttpError } from "@/lib/projects";

export const metadata: Metadata = { title: "Редактор — MAKAM Kitchen Studio" };

async function ProjectEditor({ id }: { id: string }) {
  await connection();
  const user = await requirePageUser();
  let project;
  try {
    project = await getProject(user.companyId, id);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) notFound();
    const message = e instanceof HttpError ? e.message : "Не удалось открыть проект";
    return (
      <main className="mx-auto max-w-xl p-10">
        <p className="text-destructive">{message}</p>
        <Link href="/projects" className="mt-4 inline-block text-sm underline">
          К списку проектов
        </Link>
      </main>
    );
  }
  return <Editor project={project} />;
}

export default function EditorPage({ params }: PageProps<"/projects/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Загрузка проекта…</p>}>
      {params.then(({ id }) => (
        <ProjectEditor id={id} />
      ))}
    </Suspense>
  );
}
