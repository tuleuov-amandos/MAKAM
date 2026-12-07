import { handle, readJson } from "@/lib/api";
import { projectFileSchema } from "@/lib/project-file";
import { createProject, parseDocument } from "@/lib/projects";

/** Creates a project from an exported project file (JSON). */
export async function POST(request: Request) {
  return handle(async () => {
    const file = projectFileSchema.parse(await readJson(request));
    const project = await createProject(file.name, parseDocument(file.document));
    return Response.json({ project }, { status: 201 });
  });
}
