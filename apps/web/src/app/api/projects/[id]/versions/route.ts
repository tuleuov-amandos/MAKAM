import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { createVersion, listVersions } from "@/lib/projects";
import { requireUser } from "@/lib/auth";

export async function GET(_req: Request, ctx: RouteContext<"/api/projects/[id]/versions">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    return Response.json({ versions: await listVersions(user.companyId, id) }, { headers: { "Cache-Control": "no-store" } });
  });
}

const createSchema = z.object({ label: z.string().trim().max(120).nullable().optional() });

export async function POST(request: Request, ctx: RouteContext<"/api/projects/[id]/versions">) {
  return handle(async () => {
    const user = await requireUser();
    const { id } = await ctx.params;
    const { label } = createSchema.parse(await readJson(request));
    return Response.json({ version: await createVersion(user.companyId, id, label || null) }, { status: 201 });
  });
}
