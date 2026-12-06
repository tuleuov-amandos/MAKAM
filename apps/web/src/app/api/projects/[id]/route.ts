import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { deleteProject, getProject, parseDocument, projectNameSchema, renameProject, saveProject } from "@/lib/projects";

export async function GET(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    return Response.json({ project: await getProject(id) }, { headers: { "Cache-Control": "no-store" } });
  });
}

const saveSchema = z.object({ document: z.unknown(), baseUpdatedAt: z.iso.datetime() });

export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const body = saveSchema.parse(await readJson(request));
    const project = await saveProject(id, parseDocument(body.document), body.baseUpdatedAt);
    return Response.json({ project });
  });
}

const renameSchema = z.object({ name: projectNameSchema });

export async function PATCH(request: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { name } = renameSchema.parse(await readJson(request));
    return Response.json({ project: await renameProject(id, name) });
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    await deleteProject(id);
    return new Response(null, { status: 204 });
  });
}
