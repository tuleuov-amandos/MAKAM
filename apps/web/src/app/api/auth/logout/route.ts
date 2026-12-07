import { handle } from "@/lib/api";
import { endSession } from "@/lib/auth";

export async function POST() {
  return handle(async () => {
    await endSession();
    return Response.json({ ok: true });
  });
}
