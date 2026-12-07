import { handle, readJson } from "@/lib/api";
import { isHttps, requireUser, startSession } from "@/lib/auth";
import { changeOwnPassword } from "@/lib/users";

/** Changes the signed-in user's password; other devices are signed out. */
export async function PUT(request: Request) {
  return handle(async () => {
    const user = await requireUser();
    await changeOwnPassword(user.id, await readJson(request));
    await startSession(user.id, isHttps(request));
    return Response.json({ ok: true });
  });
}
