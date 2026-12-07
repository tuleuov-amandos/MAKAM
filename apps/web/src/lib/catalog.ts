import { checkSettings, productionSettingsSchema, type Catalogue, type ProductionSettings } from "@makam/calculation-engine";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/projects";

/**
 * Catalogues of materials, edge bands and hardware, and the production
 * settings (Этап 3). Everything here is entered by the user: nothing is
 * pre-filled, so no production value is invented by the application.
 */

function db() {
  const client = getDb();
  if (!client) throw new HttpError(503, "База данных не подключена");
  return client;
}

const name = z.string().trim().min(1, "Введите название").max(120, "Слишком длинное название");
const mm = (max: number) => z.number().int("Целое число миллиметров").min(1, "Больше 0").max(max);

export const MATERIAL_KINDS = ["chipboard", "mdf", "hdf", "plywood", "worktop", "other"] as const;
export const MATERIAL_KIND_NAMES: Record<(typeof MATERIAL_KINDS)[number], string> = {
  chipboard: "ЛДСП",
  mdf: "МДФ",
  hdf: "ХДФ",
  plywood: "Фанера",
  worktop: "Столешница",
  other: "Другое",
};
export const HARDWARE_KINDS = ["hinge", "slide", "leg", "handle", "shelf-support", "lift", "other"] as const;
export const HARDWARE_KIND_NAMES: Record<(typeof HARDWARE_KINDS)[number], string> = {
  hinge: "Петли",
  slide: "Направляющие",
  leg: "Опоры",
  handle: "Ручки",
  "shelf-support": "Полкодержатели",
  lift: "Подъёмные механизмы",
  other: "Другое",
};

export const materialInputSchema = z.object({
  name,
  kind: z.enum(MATERIAL_KINDS),
  thickness: mm(200),
  sheetLength: mm(10_000).nullable().default(null),
  sheetWidth: mm(10_000).nullable().default(null),
  grain: z.boolean().default(false),
  supplier: z.string().trim().max(120).nullable().default(null),
  article: z.string().trim().max(60).nullable().default(null),
});
export const edgeBandInputSchema = z.object({
  name,
  /** Tenths of a millimetre: 0.4 mm → 4. */
  thicknessTenthMm: z
    .number()
    .int("Толщина кромки — с одним знаком после запятой")
    .min(1, "Толщина кромки — от 0,1 до 10 мм")
    .max(100, "Толщина кромки — от 0,1 до 10 мм (например 0,4 или 2)"),
  width: mm(200),
});
export const hardwareInputSchema = z.object({
  name,
  kind: z.enum(HARDWARE_KINDS),
  unit: z.string().trim().min(1, "Укажите единицу").max(20),
});

const archived = z.object({ archived: z.boolean() });

export const CATALOGUES = {
  materials: { input: materialInputSchema },
  "edge-bands": { input: edgeBandInputSchema },
  hardware: { input: hardwareInputSchema },
} as const;
export type CatalogueName = keyof typeof CATALOGUES;

export function catalogueName(value: string): CatalogueName {
  if (value in CATALOGUES) return value as CatalogueName;
  throw new HttpError(404, "Каталог не найден");
}

function model(c: CatalogueName) {
  const client = db();
  // The three models share the shape this module uses (id, archived, timestamps).
  if (c === "materials") return client.material as unknown as GenericDelegate;
  if (c === "edge-bands") return client.edgeBand as unknown as GenericDelegate;
  return client.hardware as unknown as GenericDelegate;
}

interface GenericDelegate {
  findMany(args: object): Promise<Record<string, unknown>[]>;
  findUniqueOrThrow(args: object): Promise<Record<string, unknown>>;
  create(args: object): Promise<Record<string, unknown>>;
  updateMany(args: object): Promise<{ count: number }>;
}

/** Catalogues belong to a company: entries of other companies are never listed or changed. */
export async function listCatalogue(companyId: string, c: CatalogueName) {
  return model(c).findMany({ where: { companyId }, orderBy: [{ archived: "asc" }, { name: "asc" }] });
}

export async function createCatalogueEntry(companyId: string, c: CatalogueName, input: unknown) {
  const data = CATALOGUES[c].input.parse(input);
  return model(c).create({ data: { ...data, companyId } });
}

/** Edits an entry or archives it (entries are archived, not deleted, so old projects keep their names). */
export async function updateCatalogueEntry(companyId: string, c: CatalogueName, id: string, input: unknown) {
  const data = CATALOGUES[c].input.partial().merge(archived.partial()).parse(input);
  const result = await model(c).updateMany({ where: { id, companyId }, data });
  if (result.count === 0) throw new HttpError(404, "Запись не найдена");
  return model(c).findUniqueOrThrow({ where: { id } });
}

/** Active catalogue entries in the form the calculation engine needs. */
export async function getCatalogue(companyId: string): Promise<Catalogue> {
  const client = db();
  const where = { archived: false, companyId };
  const [materials, edgeBands, hardware] = await Promise.all([
    client.material.findMany({ where, orderBy: { name: "asc" } }),
    client.edgeBand.findMany({ where, orderBy: { name: "asc" } }),
    client.hardware.findMany({ where, orderBy: { name: "asc" } }),
  ]);
  return {
    materials: materials.map((m) => ({
      id: m.id,
      name: m.name,
      thickness: m.thickness,
      sheetLength: m.sheetLength,
      sheetWidth: m.sheetWidth,
      grain: m.grain,
    })),
    edgeBands: edgeBands.map((e) => ({ id: e.id, name: e.name, thicknessTenthMm: e.thicknessTenthMm })),
    hardware: hardware.map((h) => ({ id: h.id, name: h.name, unit: h.unit })),
  };
}

/** Stored production settings of the company (possibly incomplete), or null if never saved. */
export async function getProductionSettings(companyId: string): Promise<unknown> {
  const row = await db().productionSettings.findUnique({ where: { companyId } });
  return row?.settings ?? null;
}

/** Saves complete, valid settings that refer to existing catalogue entries; otherwise 422 with the problems. */
export async function saveProductionSettings(companyId: string, input: unknown): Promise<ProductionSettings> {
  productionSettingsSchema.parse(input); // field errors first (422 via handle)
  const { settings, missing } = checkSettings(input, await getCatalogue(companyId));
  if (!settings) throw new HttpError(422, missing.join("; "));
  const json = settings as unknown as Prisma.InputJsonValue;
  await db().productionSettings.upsert({ where: { companyId }, create: { companyId, settings: json }, update: { settings: json } });
  return settings;
}
