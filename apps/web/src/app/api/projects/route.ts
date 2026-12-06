import { connection } from "next/server";
import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { createProject, documentFromTemplate, listProjects, projectNameSchema, roomTemplateSchema } from "@/lib/projects";

export async function GET() {
  await connection();
  return handle(async () => Response.json({ projects: await listProjects() }));
}

const createSchema = z.object({ name: projectNameSchema, template: roomTemplateSchema });

export async function POST(request: Request) {
  return handle(async () => {
    const body = createSchema.parse(await readJson(request));
    const project = await createProject(body.name, documentFromTemplate(body.template));
    return Response.json({ project }, { status: 201 });
  });
}
