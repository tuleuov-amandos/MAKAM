import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/projects";
import type { Role } from "@/lib/roles";

/**
 * Sessions (Этап 5): a random 32-byte token in an httpOnly cookie; the
 * database keeps only its SHA-256, the user and the expiry. Signing out or
 * deactivating a user removes the rows, so a stolen cookie stops working.
 * This is the "database session" pattern of the Next.js authentication guide.
 */
export const SESSION_COOKIE = "makam_session";
const SESSION_DAYS = 30;

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  companyId: string;
  companyName: string;
}

function db() {
  const client = getDb();
  if (!client) throw new HttpError(503, "База данных не подключена");
  return client;
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The signed-in user of this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  if (!getDb()) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const session = await db().session.findUnique({
    where: { id: tokenHash(token) },
    include: { user: { include: { company: { select: { name: true } } } } },
  });
  if (!session || session.expiresAt.getTime() <= Date.now() || !session.user.active) return null;
  const u = session.user;
  return { id: u.id, email: u.email, name: u.name, role: u.role, companyId: u.companyId, companyName: u.company.name };
});

/** For API routes: the user, or 401 (not signed in) / 403 (role not allowed). */
export async function requireUser(roles?: readonly Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Войдите в систему");
  if (roles && !roles.includes(user.role)) throw new HttpError(403, "Недостаточно прав для этого действия");
  return user;
}

/** For pages: the user, or a redirect to the sign-in page. Pages check roles themselves and explain. */
export async function requirePageUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Starts a session and sets the cookie (route handlers only). */
export async function startSession(userId: string, secure: boolean): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db().session.create({ data: { id: tokenHash(token), userId, expiresAt } });
  // Expired sessions are removed now and then, on sign-in.
  await db().session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", expires: expiresAt });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db().session.deleteMany({ where: { id: tokenHash(token) } });
  jar.delete(SESSION_COOKIE);
}

/** Cookies get the Secure flag over HTTPS (Vercel, VPS behind TLS), not on plain-HTTP localhost. */
export function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
}
