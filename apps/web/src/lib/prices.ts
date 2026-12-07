import { emptyPriceList, priceListSchema, type PriceList } from "@makam/pricing";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/projects";

/**
 * Price lists (Этап 4): prices in whole tenge, entered by the user. One list
 * is active and used for project costs.
 */

function db() {
  const client = getDb();
  if (!client) throw new HttpError(503, "База данных не подключена");
  return client;
}

export interface PriceListRecord {
  id: string;
  name: string;
  active: boolean;
  prices: PriceList;
  updatedAt: string;
}

function toRecord(row: { id: string; name: string; active: boolean; prices: unknown; updatedAt: Date }): PriceListRecord {
  const parsed = priceListSchema.safeParse(row.prices);
  return { id: row.id, name: row.name, active: row.active, prices: parsed.success ? parsed.data : emptyPriceList(), updatedAt: row.updatedAt.toISOString() };
}

const json = (p: PriceList) => p as unknown as Prisma.InputJsonValue;

/** Price lists belong to a company; each company has its own active list. */
export async function listPriceLists(companyId: string): Promise<PriceListRecord[]> {
  const rows = await db().priceList.findMany({ where: { companyId }, orderBy: [{ active: "desc" }, { createdAt: "asc" }] });
  return rows.map(toRecord);
}

export async function getActivePriceList(companyId: string): Promise<PriceListRecord | null> {
  const row = await db().priceList.findFirst({ where: { active: true, companyId } });
  return row ? toRecord(row) : null;
}

const nameSchema = z.string().trim().min(1, "Введите название").max(120);

/** A new list: a copy of `copyFrom` (or empty). The first list becomes active. */
export async function createPriceList(companyId: string, input: unknown): Promise<PriceListRecord> {
  const { name, copyFrom } = z.object({ name: nameSchema, copyFrom: z.string().nullable().default(null) }).parse(input);
  const source = copyFrom ? await db().priceList.findFirst({ where: { id: copyFrom, companyId } }) : null;
  if (copyFrom && !source) throw new HttpError(404, "Прайс не найден");
  const prices = source ? toRecord(source).prices : emptyPriceList();
  const active = (await db().priceList.count({ where: { companyId } })) === 0;
  return toRecord(await db().priceList.create({ data: { companyId, name, prices: json(prices), active } }));
}

/** Renames, replaces the prices, or makes the list active (the others become inactive). */
export async function updatePriceList(companyId: string, id: string, input: unknown): Promise<PriceListRecord> {
  const patch = z.object({ name: nameSchema.optional(), prices: priceListSchema.optional(), active: z.literal(true).optional() }).parse(input);
  try {
    return await db().$transaction(async (tx) => {
      if (!(await tx.priceList.findFirst({ where: { id, companyId }, select: { id: true } }))) throw new HttpError(404, "Прайс не найден");
      if (patch.active) await tx.priceList.updateMany({ where: { companyId, active: true, NOT: { id } }, data: { active: false } });
      const row = await tx.priceList.update({
        where: { id },
        data: { name: patch.name, active: patch.active, prices: patch.prices ? json(patch.prices) : undefined },
      });
      return toRecord(row);
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") throw new HttpError(404, "Прайс не найден");
    throw e;
  }
}
