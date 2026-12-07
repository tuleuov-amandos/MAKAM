import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getProductionSettings, saveProductionSettings } from "@/lib/catalog";
import { PRODUCTION_ROLES } from "@/lib/roles";

export async function GET() {
  return handle(async () => {
    const user = await requireUser();
    return Response.json({ settings: await getProductionSettings(user.companyId) });
  });
}

export async function PUT(req: Request) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    return Response.json({ settings: await saveProductionSettings(user.companyId, await readJson(req)) });
  });
}
