import type { ProjectDocument } from "@makam/domain";
import { z } from "zod";

/**
 * Project file (JSON export): the project document as stored, with its name.
 * On import the document goes through the same migrations and checks as a
 * project loaded from the database.
 */
export const PROJECT_FILE_FORMAT = "makam-project";

export const projectFileSchema = z.object({
  format: z.literal(PROJECT_FILE_FORMAT, { error: "Это не файл проекта MAKAM" }),
  name: z.string().trim().min(1).max(200),
  document: z.unknown(),
});

export function toProjectFile(name: string, document: ProjectDocument) {
  return JSON.stringify({ format: PROJECT_FILE_FORMAT, name, exportedAt: new Date().toISOString(), document }, null, 2);
}
