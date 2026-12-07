"use client";

import { useState, type FormEvent } from "react";
import { sendJson } from "@/components/json-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/roles";
import type { UserRecord } from "@/lib/users";

const ROLE_HINTS: Record<Role, string> = {
  OWNER: "всё, включая сотрудников",
  TECHNOLOGIST: "каталоги, параметры производства, прайс, корректировки расчёта, проекты",
  DESIGNER: "проекты; расчёт — только просмотр",
};

export function TeamEditor({ initial, selfId, minPassword }: { initial: UserRecord[]; selfId: string; minPassword: number }) {
  const [users, setUsers] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const replace = (u: UserRecord) => setUsers((list) => list.map((x) => (x.id === u.id ? u : x)));

  async function patch(id: string, data: Record<string, unknown>, done: string) {
    const r = await sendJson(`/api/users/${id}`, "PATCH", data);
    if (!r.ok) return setMessage({ ok: false, text: r.error });
    replace(r.body.user as UserRecord);
    setMessage({ ok: true, text: done });
  }

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    const r = await sendJson("/api/users", "POST", f);
    if (!r.ok) return setMessage({ ok: false, text: r.error });
    setUsers((list) => [...list, r.body.user as UserRecord]);
    form.reset();
    setMessage({ ok: true, text: "Сотрудник добавлен. Сообщите ему почту и пароль; пароль он может сменить в профиле." });
  }

  return (
    <>
      {message && (
        <p className={message.ok ? "mt-4 text-sm text-muted-foreground" : "mt-4 text-sm text-destructive"} role="status" data-testid="team-message">
          {message.text}
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm" data-testid="team">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3 font-normal">Сотрудник</th>
              <th className="py-1 pr-3 font-normal">Роль</th>
              <th className="py-1 pr-3 font-normal">Доступ</th>
              <th className="py-1 font-normal">Пароль</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t align-top" data-testid={`user-${u.email}`}>
                <td className="py-2 pr-3">
                  {u.name}
                  {u.id === selfId && <span className="text-muted-foreground"> (вы)</span>}
                  <div className="text-xs text-muted-foreground">{u.email}</div>
                </td>
                <td className="py-2 pr-3">
                  <select
                    aria-label={`Роль: ${u.name}`}
                    className="h-8 rounded-md border bg-card px-2"
                    value={u.role}
                    onChange={(e) => void patch(u.id, { role: e.target.value }, "Роль изменена")}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2 pr-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={u.active}
                      onChange={(e) => void patch(u.id, { active: e.target.checked }, e.target.checked ? "Доступ включён" : "Доступ отключён")}
                    />
                    {u.active ? "Включён" : "Отключён"}
                  </label>
                </td>
                <td className="py-2">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem("password") as HTMLInputElement;
                      void patch(u.id, { password: input.value }, "Пароль задан; прежние входы сотрудника завершены").then(() => (input.value = ""));
                    }}
                  >
                    <Input name="password" type="password" autoComplete="new-password" placeholder="Новый пароль" minLength={minPassword} required className="h-8 w-40" />
                    <Button type="submit" size="sm" variant="outline">
                      Задать
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 grid gap-1 text-xs text-muted-foreground">
        {ROLES.map((r) => (
          <li key={r}>
            <span className="font-medium text-foreground">{ROLE_LABELS[r]}</span> — {ROLE_HINTS[r]}
          </li>
        ))}
      </ul>

      <h2 className="mt-8 mb-3 text-lg font-semibold">Добавить сотрудника</h2>
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-2" data-testid="add-user">
        <label className="grid gap-1 text-sm">
          Имя
          <Input name="name" required maxLength={120} />
        </label>
        <label className="grid gap-1 text-sm">
          Почта
          <Input name="email" type="email" required />
        </label>
        <label className="grid gap-1 text-sm">
          Роль
          <select name="role" className="h-9 rounded-md border bg-card px-2" defaultValue="DESIGNER">
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Начальный пароль (не короче {minPassword} символов)
          <Input name="password" type="password" autoComplete="new-password" required minLength={minPassword} />
        </label>
        <Button type="submit" className="justify-self-start">
          Добавить
        </Button>
      </form>
    </>
  );
}
