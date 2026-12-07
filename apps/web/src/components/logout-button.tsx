"use client";

import { useRouter } from "next/navigation";
import { sendJson } from "@/components/json-form";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="underline"
      data-testid="logout"
      onClick={async () => {
        await sendJson("/api/auth/logout", "POST", {});
        router.replace("/login");
        router.refresh();
      }}
    >
      Выйти
    </button>
  );
}
