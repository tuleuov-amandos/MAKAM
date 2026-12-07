import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createUser, listUsers } from "@/lib/users";

export async function GET() {
  return handle(async () => {
    const user = await requireUser(["OWNER"]);
    return Response.json({ users: await listUsers(user.companyId) });
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const user = await requireUser(["OWNER"]);
    return Response.json({ user: await createUser(user.companyId, await readJson(request)) }, { status: 201 });
  });
}
