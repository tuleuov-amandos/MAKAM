import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { catalogueName, updateCatalogueEntry } from "@/lib/catalog";
import { PRODUCTION_ROLES } from "@/lib/roles";

/** Edits or archives an entry. There is no DELETE: projects may refer to the entry. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/catalog/[catalogue]/[id]">) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    const { catalogue, id } = await ctx.params;
    return Response.json({ entry: await updateCatalogueEntry(user.companyId, catalogueName(catalogue), id, await readJson(req)) });
  });
}
