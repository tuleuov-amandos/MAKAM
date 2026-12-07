import { handle, readJson } from "@/lib/api";
import { isHttps, startSession } from "@/lib/auth";
import { checkLogin } from "@/lib/users";

export async function POST(request: Request) {
  return handle(async () => {
    const userId = await checkLogin(await readJson(request));
    await startSession(userId, isHttps(request));
    return Response.json({ ok: true });
  });
}
