import { handle, readJson } from "@/lib/api";
import { createPriceList, listPriceLists } from "@/lib/prices";

export async function GET() {
  return handle(async () => Response.json({ priceLists: await listPriceLists() }));
}

export async function POST(req: Request) {
  return handle(async () => Response.json({ priceList: await createPriceList(await readJson(req)) }, { status: 201 }));
}
