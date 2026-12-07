import {
  add,
  boundsOf,
  normalizeAngle,
  rotate,
  sub,
  type Point,
} from "./geometry";
import {
  cabinetConfigSchema,
  itemCorners,
  projectDocumentSchema,
  kitchenSettingsSchema,
  quoteChoicesSchema,
  type QuoteChoices,
  type CabinetConfig,
  type KitchenSettings,
  type PlacedItem,
  type ProjectDocument,
  type ProjectFinishes,
} from "./project";
import { newId } from "./ids";
import { validateRoom, type Opening, type Room } from "./room";

/**
 * Pure operations on a project document. Each returns a new document and
 * never mutates its input, so the editor can keep them in undo history.
 */

export type ItemPatch = Partial<
  Pick<
    PlacedItem,
    "name" | "x" | "y" | "rotation" | "width" | "depth" | "height" | "elevation"
  >
>;

const SIZE_FIELDS = ["width", "depth", "height"] as const;

/** Problems with an item patch, in the user's language; empty when valid. */
export function validateItemPatch(patch: ItemPatch): string[] {
  const problems: string[] = [];
  for (const f of SIZE_FIELDS) {
    const v = patch[f];
    if (v !== undefined && (!Number.isInteger(v) || v <= 0 || v > 10_000)) {
      problems.push(
        `Размер должен быть целым числом миллиметров от 1 до 10000`,
      );
    }
  }
  if (
    patch.elevation !== undefined &&
    (!Number.isInteger(patch.elevation) ||
      patch.elevation < 0 ||
      patch.elevation > 10_000)
  ) {
    problems.push("Высота установки должна быть целым числом миллиметров от 0");
  }
  for (const f of ["x", "y", "rotation"] as const) {
    const v = patch[f];
    if (v !== undefined && !Number.isFinite(v))
      problems.push("Координаты должны быть числами");
  }
  if (
    patch.name !== undefined &&
    (patch.name.trim().length === 0 || patch.name.length > 100)
  ) {
    problems.push("Название должно быть от 1 до 100 символов");
  }
  return problems;
}

export function addItems(
  doc: ProjectDocument,
  items: PlacedItem[],
): ProjectDocument {
  return { ...doc, items: [...doc.items, ...items] };
}

export function updateItem(
  doc: ProjectDocument,
  id: string,
  patch: ItemPatch,
): ProjectDocument {
  const problems = validateItemPatch(patch);
  if (problems.length > 0) throw new RangeError(problems.join("; "));
  return {
    ...doc,
    items: doc.items.map((i) =>
      i.id === id
        ? {
            ...i,
            ...patch,
            ...(patch.rotation !== undefined
              ? { rotation: normalizeAngle(patch.rotation) }
              : {}),
          }
        : i,
    ),
  };
}

/**
 * Changes the parameters of a cabinet. Throws RangeError for a plain box
 * (no config) or an invalid value. Which fronts a cabinet type allows is
 * checked by the cabinet library, which offers only those in the editor.
 */
export function updateItemConfig(
  doc: ProjectDocument,
  id: string,
  patch: Partial<CabinetConfig>,
): ProjectDocument {
  const item = doc.items.find((i) => i.id === id);
  if (!item) throw new RangeError("Модуль не найден");
  if (!item.config)
    throw new RangeError("У габаритного блока нет параметров шкафа");
  const parsed = cabinetConfigSchema.safeParse({ ...item.config, ...patch });
  if (!parsed.success) throw new RangeError("Недопустимые параметры шкафа");
  const config = parsed.data;
  if (config.blind && config.blind.width >= item.width) {
    throw new RangeError("Глухая часть должна быть уже шкафа");
  }
  return {
    ...doc,
    items: doc.items.map((i) => (i.id === id ? { ...i, config } : i)),
  };
}

/** Changes the project's default finishes. Throws RangeError for an invalid id. */
export function setProjectFinishes(
  doc: ProjectDocument,
  patch: Partial<ProjectFinishes>,
): ProjectDocument {
  const parsed = projectDocumentSchema.shape.finishes.safeParse({
    ...doc.finishes,
    ...patch,
  });
  if (!parsed.success) throw new RangeError("Недопустимая отделка");
  return { ...doc, finishes: parsed.data };
}

export function moveItems(
  doc: ProjectDocument,
  ids: readonly string[],
  dx: number,
  dy: number,
): ProjectDocument {
  const set = new Set(ids);
  return {
    ...doc,
    items: doc.items.map((i) =>
      set.has(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i,
    ),
  };
}

/** Centre of the bounding box of the given items' footprints. */
export function selectionCenter(items: readonly PlacedItem[]): Point {
  const b = boundsOf(items.flatMap((i) => itemCorners(i)));
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/** Rotates items as a group around their common centre (a single item turns in place). */
export function rotateItems(
  doc: ProjectDocument,
  ids: readonly string[],
  degrees: number,
): ProjectDocument {
  const set = new Set(ids);
  const selected = doc.items.filter((i) => set.has(i.id));
  if (selected.length === 0) return doc;
  const pivot = selectionCenter(selected);
  return {
    ...doc,
    items: doc.items.map((i) => {
      if (!set.has(i.id)) return i;
      const c = add(pivot, rotate(sub({ x: i.x, y: i.y }, pivot), degrees));
      return {
        ...i,
        x: c.x,
        y: c.y,
        rotation: normalizeAngle(i.rotation + degrees),
      };
    }),
  };
}

export function removeItems(
  doc: ProjectDocument,
  ids: readonly string[],
): ProjectDocument {
  const set = new Set(ids);
  return { ...doc, items: doc.items.filter((i) => !set.has(i.id)) };
}

/** Copies of items with new ids, shifted by `offset` (used by duplicate and paste). */
export function cloneItems(
  items: readonly PlacedItem[],
  offset: Point,
): PlacedItem[] {
  return items.map((i) => ({
    ...i,
    id: newId(),
    x: i.x + offset.x,
    y: i.y + offset.y,
  }));
}

export function duplicateItems(
  doc: ProjectDocument,
  ids: readonly string[],
  offset: Point,
): { doc: ProjectDocument; newIds: string[] } {
  const set = new Set(ids);
  const copies = cloneItems(
    doc.items.filter((i) => set.has(i.id)),
    offset,
  );
  return { doc: addItems(doc, copies), newIds: copies.map((c) => c.id) };
}

export type ReorderDirection = "front" | "back" | "forward" | "backward";

/**
 * Changes drawing order (later items are drawn on top on the plan). Keeps the
 * relative order of the moved items.
 */
export function reorderItems(
  doc: ProjectDocument,
  ids: readonly string[],
  direction: ReorderDirection,
): ProjectDocument {
  const set = new Set(ids);
  const items = [...doc.items];
  if (direction === "front" || direction === "back") {
    const moving = items.filter((i) => set.has(i.id));
    const rest = items.filter((i) => !set.has(i.id));
    return {
      ...doc,
      items:
        direction === "front" ? [...rest, ...moving] : [...moving, ...rest],
    };
  }
  if (direction === "forward") {
    for (let k = items.length - 2; k >= 0; k--) {
      if (set.has(items[k]!.id) && !set.has(items[k + 1]!.id))
        [items[k], items[k + 1]] = [items[k + 1]!, items[k]!];
    }
  } else {
    for (let k = 1; k < items.length; k++) {
      if (set.has(items[k]!.id) && !set.has(items[k - 1]!.id))
        [items[k], items[k - 1]] = [items[k - 1]!, items[k]!];
    }
  }
  return { ...doc, items };
}

/** Replaces the room; throws with readable messages if it is invalid. Items stay where they are. */
export function setRoom(doc: ProjectDocument, room: Room): ProjectDocument {
  const problems = validateRoom(room);
  if (problems.length > 0) throw new RangeError(problems.join("; "));
  return { ...doc, room };
}

export function addOpening(
  doc: ProjectDocument,
  opening: Omit<Opening, "id">,
): { doc: ProjectDocument; id: string } {
  const id = newId("op");
  return {
    doc: setRoom(doc, {
      ...doc.room,
      openings: [...doc.room.openings, { ...opening, id }],
    }),
    id,
  };
}

export function updateOpening(
  doc: ProjectDocument,
  id: string,
  patch: Partial<Omit<Opening, "id">>,
): ProjectDocument {
  return setRoom(doc, {
    ...doc.room,
    openings: doc.room.openings.map((o) =>
      o.id === id ? { ...o, ...patch } : o,
    ),
  });
}

export function removeOpening(
  doc: ProjectDocument,
  id: string,
): ProjectDocument {
  return {
    ...doc,
    room: {
      ...doc.room,
      openings: doc.room.openings.filter((o) => o.id !== id),
    },
  };
}

/**
 * Changes the kitchen settings (countertop, plinth, cornice); each part is
 * patched separately. Throws RangeError for an invalid value.
 */
/** Changes the choices for the quick price by tariffs. Extras with quantity 0 are dropped. */
export function setQuote(
  doc: ProjectDocument,
  patch: Partial<QuoteChoices>,
): ProjectDocument {
  const next = { ...doc.quote, ...patch };
  next.extras = Object.fromEntries(
    Object.entries(next.extras).filter(([, v]) => v !== 0),
  );
  const parsed = quoteChoicesSchema.safeParse(next);
  if (!parsed.success)
    throw new RangeError(
      parsed.error.issues[0]?.message ?? "Недопустимое значение",
    );
  return { ...doc, quote: parsed.data };
}

/** Sum of the widths of the lower cabinets, mm: the default running length of the kitchen. */
export function lowerRunLength(doc: ProjectDocument): number {
  return doc.items
    .filter((i) => i.kind === "base")
    .reduce((s, i) => s + i.width, 0);
}

export function setKitchenSettings(
  doc: ProjectDocument,
  patch: { [K in keyof KitchenSettings]?: Partial<KitchenSettings[K]> },
): ProjectDocument {
  const next = {
    countertop: { ...doc.kitchen.countertop, ...patch.countertop },
    plinth: { ...doc.kitchen.plinth, ...patch.plinth },
    cornice: { ...doc.kitchen.cornice, ...patch.cornice },
  };
  const parsed = kitchenSettingsSchema.safeParse(next);
  if (!parsed.success) throw new RangeError("Недопустимое значение");
  return { ...doc, kitchen: parsed.data };
}
