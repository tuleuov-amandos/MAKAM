import { handle, readJson } from "@/lib/api";
import { isHttps, startSession } from "@/lib/auth";
import { registerCompany } from "@/lib/users";

/** A new company and its owner; signs the owner in. */
export async function POST(request: Request) {
  return handle(async () => {
    const { userId } = await registerCompany(await readJson(request));
    await startSession(userId, isHttps(request));
    return Response.json({ ok: true }, { status: 201 });
  });
}
