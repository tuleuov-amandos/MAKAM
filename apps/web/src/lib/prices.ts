import { emptyPriceList, priceListSchema, type PriceList } from "@makam/pricing";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { parseMaterialTable } from "@/lib/material-import";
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

/**
 * Adds materials from a table (see material-import.ts) to the company's
 * catalogue and their sheet prices to the active price list (a list
 * «Основной прайс» is created if the company has none). A material already in
 * the catalogue — same article, or same name when there is no article — is
 * updated instead of added. Other prices of the list are kept.
 */
export async function importMaterials(companyId: string, text: string) {
  const { rows, errors } = parseMaterialTable(text);
  if (rows.length === 0) throw new HttpError(422, errors[0] ?? "В таблице нет материалов");
  return db().$transaction(async (tx) => {
    let created = 0;
    let updated = 0;
    const priced: Record<string, number> = {};
    for (const r of rows) {
      const data = {
        name: r.name,
        kind: r.kind,
        thickness: r.thickness,
        sheetLength: r.sheetLength,
        sheetWidth: r.sheetWidth,
        grain: r.grain,
        supplier: r.supplier,
        article: r.article,
      };
      const existing = await tx.material.findFirst({
        where: { companyId, archived: false, ...(r.article ? { article: r.article } : { name: r.name }) },
        select: { id: true },
      });
      const id = existing ? (await tx.material.update({ where: { id: existing.id }, data })).id : (await tx.material.create({ data: { ...data, companyId } })).id;
      if (existing) updated++;
      else created++;
      if (r.price !== null) priced[id] = r.price;
    }
    let list = await tx.priceList.findFirst({ where: { companyId, active: true } });
    if (!list && Object.keys(priced).length > 0) {
      list = await tx.priceList.create({ data: { companyId, name: "Основной прайс", prices: json(emptyPriceList()), active: true } });
    }
    if (list && Object.keys(priced).length > 0) {
      const prices = toRecord(list).prices;
      for (const [id, perSheet] of Object.entries(priced)) {
        prices.materials[id] = { perSheet, perSquareMeter: prices.materials[id]?.perSquareMeter ?? null };
      }
      await tx.priceList.update({ where: { id: list.id }, data: { prices: json(prices) } });
    }
    return { created, updated, priced: Object.keys(priced).length, priceList: list?.name ?? null, errors };
  });
}
