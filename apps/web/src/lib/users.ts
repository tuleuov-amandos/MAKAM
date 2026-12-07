import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { hashPassword, PASSWORD_MIN_LENGTH, verifyPassword } from "@/lib/password";
import { HttpError } from "@/lib/projects";
import { ROLES, type Role } from "@/lib/roles";

/** Companies and users (Этап 5). */

function db() {
  const client = getDb();
  if (!client) throw new HttpError(503, "База данных не подключена");
  return client;
}

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Введите адрес электронной почты");
const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Пароль — не короче ${PASSWORD_MIN_LENGTH} символов`)
  .max(200, "Слишком длинный пароль");
const personSchema = z.string().trim().min(1, "Введите имя").max(120);

export const registerSchema = z.object({
  companyName: z.string().trim().min(1, "Введите название компании").max(120),
  name: personSchema,
  email: emailSchema,
  password: passwordSchema,
});

/**
 * A new company with its owner. The very first company also takes over the
 * data made before companies existed (projects, catalogues, settings, prices).
 */
export async function registerCompany(input: unknown): Promise<{ userId: string }> {
  const data = registerSchema.parse(input);
  const passwordHash = await hashPassword(data.password);
  try {
    return await db().$transaction(async (tx) => {
      // One registration at a time decides which company is the first.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
      const first = (await tx.company.count()) === 0;
      const company = await tx.company.create({ data: { name: data.companyName } });
      const user = await tx.user.create({
        data: { companyId: company.id, email: data.email, name: data.name, passwordHash, role: "OWNER" },
      });
      if (first) {
        const legacy = { where: { companyId: null }, data: { companyId: company.id } };
        await tx.project.updateMany(legacy);
        await tx.material.updateMany(legacy);
        await tx.edgeBand.updateMany(legacy);
        await tx.hardware.updateMany(legacy);
        await tx.priceList.updateMany(legacy);
        await tx.productionSettings.updateMany(legacy);
      }
      return { userId: user.id };
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new HttpError(409, "Пользователь с такой почтой уже есть");
    throw e;
  }
}

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
// Verified when the e-mail is unknown, so the answer takes as long as for a known one.
let dummyHash: Promise<string> | null = null;

/** Checks the e-mail and password; returns the user id. Locks the account for a while after repeated failures. */
export async function checkLogin(input: unknown): Promise<string> {
  const { email, password } = z.object({ email: emailSchema, password: z.string().max(200) }).parse(input);
  const fail = new HttpError(401, "Неверная почта или пароль");
  const user = await db().user.findUnique({ where: { email } });
  if (!user) {
    dummyHash ??= hashPassword("not-a-real-password");
    await verifyPassword(password, await dummyHash);
    throw fail;
  }
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw new HttpError(429, `Слишком много неудачных попыток. Попробуйте через ${LOCK_MINUTES} минут.`);
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    const failed = user.failedLogins + 1;
    await db().user.update({
      where: { id: user.id },
      data: failed >= MAX_FAILED ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedLogins: failed },
    });
    throw fail;
  }
  if (!user.active) throw new HttpError(403, "Учётная запись отключена. Обратитесь к владельцу компании.");
  if (user.failedLogins > 0 || user.lockedUntil) await db().user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  return user.id;
}

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  createdAt: string;
}

const userSelect = { id: true, email: true, name: true, role: true, active: true, createdAt: true } as const;
const toRecord = (u: { id: string; email: string; name: string; role: Role; active: boolean; createdAt: Date }): UserRecord => ({
  ...u,
  createdAt: u.createdAt.toISOString(),
});

export async function listUsers(companyId: string): Promise<UserRecord[]> {
  const rows = await db().user.findMany({ where: { companyId }, orderBy: [{ active: "desc" }, { name: "asc" }], select: userSelect });
  return rows.map(toRecord);
}

/** The owner adds a user with a starting password, which the user can change later. */
export async function createUser(companyId: string, input: unknown): Promise<UserRecord> {
  const data = z.object({ name: personSchema, email: emailSchema, role: z.enum(ROLES), password: passwordSchema }).parse(input);
  try {
    const row = await db().user.create({
      data: { companyId, name: data.name, email: data.email, role: data.role, passwordHash: await hashPassword(data.password) },
      select: userSelect,
    });
    return toRecord(row);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new HttpError(409, "Пользователь с такой почтой уже есть");
    throw e;
  }
}

/**
 * Changes a user's name, role, access or password. A company always keeps an
 * active owner, and owners cannot lock themselves out.
 */
export async function updateUser(companyId: string, actorId: string, id: string, input: unknown): Promise<UserRecord> {
  const patch = z
    .object({ name: personSchema.optional(), role: z.enum(ROLES).optional(), active: z.boolean().optional(), password: passwordSchema.optional() })
    .parse(input);
  return db().$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id, companyId } });
    if (!user) throw new HttpError(404, "Пользователь не найден");
    const losesOwner = user.role === "OWNER" && ((patch.role && patch.role !== "OWNER") || patch.active === false);
    if (losesOwner && id === actorId) throw new HttpError(422, "Нельзя снять права владельца или отключить самого себя");
    if (losesOwner && (await tx.user.count({ where: { companyId, role: "OWNER", active: true } })) <= 1) {
      throw new HttpError(422, "В компании должен остаться активный владелец");
    }
    const row = await tx.user.update({
      where: { id },
      data: {
        name: patch.name,
        role: patch.role,
        active: patch.active,
        passwordHash: patch.password ? await hashPassword(patch.password) : undefined,
        ...(patch.password ? { failedLogins: 0, lockedUntil: null } : {}),
      },
      select: userSelect,
    });
    // Access removed or password reset: sign the user out everywhere.
    if (patch.active === false || patch.password) await tx.session.deleteMany({ where: { userId: id } });
    return toRecord(row);
  });
}

export async function changeOwnPassword(userId: string, input: unknown): Promise<void> {
  const { current, next } = z.object({ current: z.string().max(200), next: passwordSchema }).parse(input);
  const user = await db().user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await verifyPassword(current, user.passwordHash))) throw new HttpError(422, "Текущий пароль неверен");
  await db().user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(next) } });
  // Other devices are signed out; the caller starts a new session for this one.
  await db().session.deleteMany({ where: { userId } });
}
