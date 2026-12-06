import { z } from "zod";
import { HttpError } from "@/lib/projects";

// Validation messages in the user's language.
z.config(z.locales.ru());

/** Runs a route handler body and turns known errors into JSON responses. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof z.ZodError) {
      return Response.json({ error: e.issues[0]?.message ?? "Некорректные данные" }, { status: 422 });
    }
    if (e instanceof RangeError) return Response.json({ error: e.message }, { status: 422 });
    // Unknown errors: log on the server, never echo internals to the client.
    console.error(e);
    return Response.json({ error: "Внутренняя ошибка сервера" }, { status: 500 });
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Ожидался JSON");
  }
}
