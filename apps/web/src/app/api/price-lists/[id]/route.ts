import { handle, readJson } from "@/lib/api";
import { updatePriceList } from "@/lib/prices";

export async function PATCH(req: Request, ctx: RouteContext<"/api/price-lists/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    return Response.json({ priceList: await updatePriceList(id, await readJson(req)) });
  });
}
