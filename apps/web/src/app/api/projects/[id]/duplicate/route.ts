import { handle } from "@/lib/api";
import { duplicateProject } from "@/lib/projects";
import { requireUser } from "@/lib/auth";

export async function POST(_req: Request, ctx: RouteContext<"/api/projects/[id]/duplicate">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    return Response.json({ project: await duplicateProject(user.companyId, id) }, { status: 201 });
  });
}
