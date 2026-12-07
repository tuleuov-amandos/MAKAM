import { handle } from "@/lib/api";
import { HttpError, restoreVersion } from "@/lib/projects";
import { requireUser } from "@/lib/auth";

export async function POST(_req: Request, ctx: RouteContext<"/api/projects/[id]/versions/[version]/restore">) {
  return handle(async () => {
    const user = await requireUser();
    const { id, version } = await ctx.params;
    const n = Number(version);
    if (!Number.isInteger(n) || n < 1) throw new HttpError(400, "Некорректный номер версии");
    return Response.json({ project: await restoreVersion(user.companyId, id, n) });
  });
}
