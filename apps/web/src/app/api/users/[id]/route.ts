import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { updateUser } from "@/lib/users";

export async function PATCH(request: Request, ctx: RouteContext<"/api/users/[id]">) {
  return handle(async () => {
    const actor = await requireUser(["OWNER"]);
    const { id } = await ctx.params;
    return Response.json({ user: await updateUser(actor.companyId, actor.id, id, await readJson(request)) });
  });
}
