import {
  DEFAULT_FINISHES,
  defaultKitchen,
  emptyAdjustments,
  emptyProjectEstimate,
  emptyQuote,
  PROJECT_SCHEMA_VERSION,
  projectDocumentSchema,
  type ProjectDocument,
} from "./project";

/**
 * Upgrades a stored project document to the current format.
 *
 * To change the format: bump PROJECT_SCHEMA_VERSION, add a step
 * `MIGRATIONS[oldVersion] = (doc) => newDoc`, and test it with a real
 * document of the old version. Steps must never drop user data silently.
 */
type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

const MIGRATIONS: Record<number, Migration> = {
  // v1 → v2 (stage 2): cabinet parameters and project finishes. Existing items
  // stay plain dimensioned boxes (config: null) — nothing is guessed about them.
  1: (doc) => ({
    ...doc,
    schemaVersion: 2,
    items: Array.isArray(doc.items)
      ? doc.items.map((item) =>
          typeof item === "object" && item !== null
            ? { ...item, config: null }
            : item,
        )
      : doc.items,
    finishes: { ...DEFAULT_FINISHES },
  }),
  // v2 → v3: blind corner cabinets and kitchen settings (countertop, plinth,
  // cornice). Existing cabinets are ordinary ones (blind: null).
  2: (doc) => ({
    ...doc,
    schemaVersion: 3,
    items: Array.isArray(doc.items)
      ? doc.items.map((item) =>
          typeof item === "object" &&
          item !== null &&
          "config" in item &&
          item.config &&
          typeof item.config === "object"
            ? { ...item, config: { ...item.config, blind: null } }
            : item,
        )
      : doc.items,
    kitchen: defaultKitchen(),
  }),
  // v3 → v4 (stage 3): the technologist's corrections to the calculation; none yet.
  3: (doc) => ({ ...doc, schemaVersion: 4, calculation: emptyAdjustments() }),
  // v4 → v5: choices for the quick price by tariffs; nothing chosen yet.
  4: (doc) => ({ ...doc, schemaVersion: 5, quote: emptyQuote() }),
  // v5 → v6: the project's own sheet materials for the estimate; none yet (the price list's).
  5: (doc) => ({
    ...doc,
    schemaVersion: 6,
    quote:
      typeof doc.quote === "object" && doc.quote !== null
        ? { ...doc.quote, estimate: emptyProjectEstimate() }
        : doc.quote,
  }),
};

export class ProjectMigrationError extends Error {}

export function migrateProjectDocument(input: unknown): ProjectDocument {
  if (typeof input !== "object" || input === null)
    throw new ProjectMigrationError("Документ проекта повреждён");
  let doc = input as Record<string, unknown>;
  const initial = doc.schemaVersion;
  if (
    typeof initial !== "number" ||
    !Number.isInteger(initial) ||
    initial < 1
  ) {
    throw new ProjectMigrationError(
      "У документа проекта нет корректной версии формата",
    );
  }
  let version: number = initial;
  if (version > PROJECT_SCHEMA_VERSION) {
    throw new ProjectMigrationError(
      `Проект сохранён более новой версией приложения (формат ${version}); обновите приложение`,
    );
  }
  while (version < PROJECT_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step)
      throw new ProjectMigrationError(
        `Нет миграции формата проекта с версии ${version}`,
      );
    doc = step(doc);
    if (typeof doc.schemaVersion !== "number" || doc.schemaVersion <= version) {
      throw new ProjectMigrationError(
        `Миграция с версии ${version} не повысила версию формата`,
      );
    }
    version = doc.schemaVersion;
  }
  const parsed = projectDocumentSchema.safeParse(doc);
  if (!parsed.success) {
    const where = parsed.error.issues
      .slice(0, 3)
      .map((i) => i.path.join("."))
      .join(", ");
    throw new ProjectMigrationError(
      `Документ проекта не прошёл проверку: ${where}`,
    );
  }
  return parsed.data as ProjectDocument;
}
