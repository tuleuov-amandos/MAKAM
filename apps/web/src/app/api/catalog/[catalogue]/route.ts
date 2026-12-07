import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { catalogueName, createCatalogueEntry, listCatalogue } from "@/lib/catalog";
import { PRODUCTION_ROLES } from "@/lib/roles";

export async function GET(_req: Request, ctx: RouteContext<"/api/catalog/[catalogue]">) {
  return handle(async () => {
    const user = await requireUser();
    const { catalogue } = await ctx.params;
    return Response.json({ entries: await listCatalogue(user.companyId, catalogueName(catalogue)) });
  });
}

export async function POST(req: Request, ctx: RouteContext<"/api/catalog/[catalogue]">) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    const { catalogue } = await ctx.params;
    const entry = await createCatalogueEntry(user.companyId, catalogueName(catalogue), await readJson(req));
    return Response.json({ entry }, { status: 201 });
  });
}
