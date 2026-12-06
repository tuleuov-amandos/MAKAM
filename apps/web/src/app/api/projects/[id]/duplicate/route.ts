import { handle } from "@/lib/api";
import { duplicateProject } from "@/lib/projects";

export async function POST(_req: Request, ctx: RouteContext<"/api/projects/[id]/duplicate">) {
  return handle(async () => {
    const { id } = await ctx.params;
    return Response.json({ project: await duplicateProject(id) }, { status: 201 });
  });
}
