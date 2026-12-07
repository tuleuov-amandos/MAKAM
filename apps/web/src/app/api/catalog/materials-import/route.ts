import { z } from "zod";
import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { importMaterials } from "@/lib/prices";
import { PRODUCTION_ROLES } from "@/lib/roles";

/** Materials with sheet prices from a pasted table or CSV (technologist or owner). */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(PRODUCTION_ROLES);
    const { text } = z.object({ text: z.string().max(2_000_000) }).parse(await readJson(req));
    return Response.json(await importMaterials(user.companyId, text));
  });
}
