import { handle, readJson } from "@/lib/api";
import { getProductionSettings, saveProductionSettings } from "@/lib/catalog";

export async function GET() {
  return handle(async () => Response.json({ settings: await getProductionSettings() }));
}

export async function PUT(req: Request) {
  return handle(async () => Response.json({ settings: await saveProductionSettings(await readJson(req)) }));
}
