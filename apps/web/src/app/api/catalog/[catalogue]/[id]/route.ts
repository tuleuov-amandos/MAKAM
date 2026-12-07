import { handle, readJson } from "@/lib/api";
import { catalogueName, updateCatalogueEntry } from "@/lib/catalog";

/** Edits or archives an entry. There is no DELETE: projects may refer to the entry. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/catalog/[catalogue]/[id]">) {
  return handle(async () => {
    const { catalogue, id } = await ctx.params;
    return Response.json({ entry: await updateCatalogueEntry(catalogueName(catalogue), id, await readJson(req)) });
  });
}
