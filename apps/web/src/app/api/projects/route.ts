import { connection } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { kitchenLayoutSchema, newProjectDocument, roomTemplateSchema } from "@/lib/new-project";
import { createProject, listProjects, projectNameSchema } from "@/lib/projects";

export async function GET() {
  await connection();
  return handle(async () => Response.json({ projects: await listProjects() }));
}

const createSchema = z.object({
  name: projectNameSchema,
  template: roomTemplateSchema,
  /** Starting furniture layout; "none" (default) creates an empty room. */
  kitchen: kitchenLayoutSchema.default("none"),
});

export async function POST(request: Request) {
  return handle(async () => {
    const body = createSchema.parse(await readJson(request));
    const { doc } = newProjectDocument(body.template, body.kitchen);
    const project = await createProject(body.name, doc);
    return Response.json({ project }, { status: 201 });
  });
}
