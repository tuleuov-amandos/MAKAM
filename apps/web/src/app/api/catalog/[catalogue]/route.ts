import { handle, readJson } from "@/lib/api";
import { catalogueName, createCatalogueEntry, listCatalogue } from "@/lib/catalog";

export async function GET(_req: Request, ctx: RouteContext<"/api/catalog/[catalogue]">) {
  return handle(async () => {
    const { catalogue } = await ctx.params;
    return Response.json({ entries: await listCatalogue(catalogueName(catalogue)) });
  });
}

export async function POST(req: Request, ctx: RouteContext<"/api/catalog/[catalogue]">) {
  return handle(async () => {
    const { catalogue } = await ctx.params;
    const entry = await createCatalogueEntry(catalogueName(catalogue), await readJson(req));
    return Response.json({ entry }, { status: 201 });
  });
}
