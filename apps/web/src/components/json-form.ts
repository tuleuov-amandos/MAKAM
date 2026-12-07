/** Sends JSON and returns the parsed body, or an error message in the user's language. */
export async function sendJson(url: string, method: string, data: unknown): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (body as { error?: string }).error ?? `Ошибка ${res.status}` };
    return { ok: true, body };
  } catch {
    return { ok: false, error: "Нет связи с сервером" };
  }
}
