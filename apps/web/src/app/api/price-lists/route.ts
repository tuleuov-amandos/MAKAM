import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createPriceList, listPriceLists } from "@/lib/prices";
import { PRODUCTION_ROLES } from "@/lib/roles";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    return Response.json({ priceLists: await listPriceLists(user.companyId) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    return Response.json({ priceList: await createPriceList(user.companyId, await readJson(req)) }, { status: 201 });
  });
}
