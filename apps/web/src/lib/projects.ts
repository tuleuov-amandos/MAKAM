import { migrateProjectDocument, PROJECT_SCHEMA_VERSION, ProjectMigrationError, type ProjectDocument } from "@makam/domain";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";

/**
 * Project persistence. Every document is validated (and migrated to the
 * current format) on the way in and on the way out, so the database never
 * holds a document the editor cannot open.
 */

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function db() {
  const client = getDb();
  if (!client) throw new HttpError(503, "База данных не подключена");
  return client;
}

export const projectNameSchema = z.string().trim().min(1, "Введите название").max(120, "Слишком длинное название");

/** Parses a document from the client or the database; throws HttpError(422) if invalid. */
export function parseDocument(input: unknown): ProjectDocument {
  try {
    return migrateProjectDocument(input);
  } catch (e) {
    if (e instanceof ProjectMigrationError) throw new HttpError(422, e.message);
    throw e;
  }
}

const toJson = (doc: ProjectDocument) => doc as unknown as Prisma.InputJsonValue;

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
}

export interface ProjectRecord extends ProjectSummary {
  document: ProjectDocument;
}

/**
 * Every function takes the company of the signed-in user: a project of
 * another company is "not found", never shown or changed.
 */
export async function listProjects(companyId: string): Promise<ProjectSummary[]> {
  const rows = await db().project.findMany({
    where: { companyId },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, updatedAt: true },
    take: 200,
  });
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
}

export async function createProject(companyId: string, name: string, document: ProjectDocument): Promise<ProjectSummary> {
  const row = await db().project.create({
    data: { companyId, name, documentSchemaVersion: PROJECT_SCHEMA_VERSION, document: toJson(document) },
    select: { id: true, name: true, updatedAt: true },
  });
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

export async function getProject(companyId: string, id: string): Promise<ProjectRecord> {
  const row = await db().project.findFirst({ where: { id, companyId } });
  if (!row) throw new HttpError(404, "Проект не найден");
  return { id: row.id, name: row.name, updatedAt: row.updatedAt.toISOString(), document: parseDocument(row.document) };
}

/**
 * Saves the document. `baseUpdatedAt` is the version the editor loaded; if
 * someone saved in between, the save is refused (409) instead of silently
 * overwriting their work.
 */
export async function saveProject(companyId: string, id: string, document: ProjectDocument, baseUpdatedAt: string): Promise<ProjectSummary> {
  const result = await db().project.updateMany({
    where: { id, companyId, updatedAt: new Date(baseUpdatedAt) },
    data: { document: toJson(document), documentSchemaVersion: PROJECT_SCHEMA_VERSION },
  });
  if (result.count === 0) {
    const exists = await db().project.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!exists) throw new HttpError(404, "Проект не найден");
    throw new HttpError(409, "Проект был изменён в другом окне. Обновите страницу, чтобы не потерять изменения.");
  }
  const row = await db().project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, updatedAt: true } });
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

export async function renameProject(companyId: string, id: string, name: string): Promise<ProjectSummary> {
  const result = await db().project.updateMany({ where: { id, companyId }, data: { name } });
  if (result.count === 0) throw new HttpError(404, "Проект не найден");
  const row = await db().project.findUniqueOrThrow({ where: { id }, select: { id: true, name: true, updatedAt: true } });
  return { ...row, updatedAt: row.updatedAt.toISOString() };
}

export async function duplicateProject(companyId: string, id: string): Promise<ProjectSummary> {
  const source = await getProject(companyId, id);
  return createProject(companyId, `${source.name} (копия)`.slice(0, 120), source.document);
}

/** Deletes a project and its versions (cascade). */
export async function deleteProject(companyId: string, id: string): Promise<void> {
  const result = await db().project.deleteMany({ where: { id, companyId } });
  if (result.count === 0) throw new HttpError(404, "Проект не найден");
}

export interface VersionSummary {
  versionNumber: number;
  label: string | null;
  createdAt: string;
}

export async function listVersions(companyId: string, projectId: string): Promise<VersionSummary[]> {
  await getProject(companyId, projectId);
  const rows = await db().projectVersion.findMany({
    where: { projectId },
    orderBy: { versionNumber: "desc" },
    select: { versionNumber: true, label: true, createdAt: true },
    take: 100,
  });
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

/** Stores the project's current saved document as a new numbered version. */
export async function createVersion(companyId: string, projectId: string, label: string | null): Promise<VersionSummary> {
  return db().$transaction(async (tx) => {
    const project = await tx.project.findFirst({ where: { id: projectId, companyId } });
    if (!project) throw new HttpError(404, "Проект не найден");
    const last = await tx.projectVersion.findFirst({
      where: { projectId },
      orderBy: { versionNumber: "desc" },
      select: { versionNumber: true },
    });
    const row = await tx.projectVersion.create({
      data: {
        projectId,
        versionNumber: (last?.versionNumber ?? 0) + 1,
        label,
        documentSchemaVersion: project.documentSchemaVersion,
        document: project.document as Prisma.InputJsonValue,
      },
      select: { versionNumber: true, label: true, createdAt: true },
    });
    return { ...row, createdAt: row.createdAt.toISOString() };
  });
}

/**
 * Restores a version. The current document is first kept as a version
 * ("Перед восстановлением версии N"), so a restore never loses work.
 */
export async function restoreVersion(companyId: string, projectId: string, versionNumber: number): Promise<ProjectRecord> {
  await getProject(companyId, projectId);
  const version = await db().projectVersion.findUnique({ where: { projectId_versionNumber: { projectId, versionNumber } } });
  if (!version) throw new HttpError(404, "Версия не найдена");
  const document = parseDocument(version.document);
  await createVersion(companyId, projectId, `Перед восстановлением версии ${versionNumber}`);
  await db().project.update({
    where: { id: projectId },
    data: { document: toJson(document), documentSchemaVersion: PROJECT_SCHEMA_VERSION },
  });
  return getProject(companyId, projectId);
}
