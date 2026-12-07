import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/roles";
import { LogoutButton } from "./logout-button";

async function Bar() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm text-muted-foreground" data-testid="user-bar">
      <span>
        {user.companyName} · <span className="text-foreground">{user.name}</span> ({ROLE_LABELS[user.role]})
      </span>
      {user.role === "OWNER" && (
        <Link href="/team" className="underline" data-testid="link-team">
          Сотрудники
        </Link>
      )}
      <Link href="/account" className="underline" data-testid="link-account">
        Профиль
      </Link>
      <LogoutButton />
    </div>
  );
}

/** The signed-in user, company and links; streams in, the page does not wait for it. */
export function UserBar() {
  return (
    <Suspense fallback={<div className="h-5" />}>
      <Bar />
    </Suspense>
  );
}
