import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { canEditProduction } from "@/lib/roles";
import { deleteProject, getProject, HttpError, parseDocument, projectNameSchema, renameProject, saveProject } from "@/lib/projects";
import { requireUser } from "@/lib/auth";

export async function GET(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    return Response.json({ project: await getProject(user.companyId, id) }, { headers: { "Cache-Control": "no-store" } });
  });
}

const saveSchema = z.object({ document: z.unknown(), baseUpdatedAt: z.iso.datetime() });

export async function PUT(request: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const body = saveSchema.parse(await readJson(request));
    const document = parseDocument(body.document);
    // Calculation corrections are the technologist's: other roles save the design only.
    if (!canEditProduction(user.role)) {
      const stored = await getProject(user.companyId, id);
      if (JSON.stringify(stored.document.calculation) !== JSON.stringify(document.calculation)) {
        throw new HttpError(403, "Корректировки расчёта может сохранять технолог или владелец");
      }
    }
    const project = await saveProject(user.companyId, id, document, body.baseUpdatedAt);
    return Response.json({ project });
  });
}

const renameSchema = z.object({ name: projectNameSchema });

export async function PATCH(request: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const { name } = renameSchema.parse(await readJson(request));
    return Response.json({ project: await renameProject(user.companyId, id, name) });
  });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/projects/[id]">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    await deleteProject(user.companyId, id);
    return new Response(null, { status: 204 });
  });
}
