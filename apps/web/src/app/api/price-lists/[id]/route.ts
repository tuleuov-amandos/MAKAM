import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { updatePriceList } from "@/lib/prices";
import { PRODUCTION_ROLES } from "@/lib/roles";

export async function PATCH(req: Request, ctx: RouteContext<"/api/price-lists/[id]">) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    const { id } = await ctx.params;
    return Response.json({ priceList: await updatePriceList(user.companyId, id, await readJson(req)) });
  });
}
