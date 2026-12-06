import {
  addItems,
  cloneItems,
  duplicateItems,
  removeItems,
  rotateItems,
  type PlacedItem,
  type ProjectDocument,
} from "@makam/domain";
import { createStore } from "zustand/vanilla";

/**
 * Editor state: the document, what is selected, and undo/redo history.
 *
 * Every change goes through `apply`, which records the previous document in
 * history. Continuous gestures (dragging, resizing) are previewed by Konva
 * itself and committed once at the end, so one gesture is one undo step.
 */

export type Selection =
  | { type: "none" }
  | { type: "items"; ids: string[] }
  | { type: "wall"; index: number }
  | { type: "opening"; id: string };

export const NO_SELECTION: Selection = { type: "none" };

export const HISTORY_LIMIT = 100;
/** Offset for pasted and duplicated items, mm. */
export const PASTE_OFFSET = { x: 100, y: 100 };

export interface EditorState {
  doc: ProjectDocument;
  /** The document as last saved; `doc !== savedDoc` means unsaved changes. */
  savedDoc: ProjectDocument;
  past: ProjectDocument[];
  future: ProjectDocument[];
  selection: Selection;
  clipboard: PlacedItem[];

  apply: (change: (doc: ProjectDocument) => ProjectDocument, selection?: Selection) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: Selection) => void;
  copy: () => void;
  paste: () => void;
  duplicate: () => void;
  deleteSelection: () => void;
  rotateSelection: (degrees: number) => void;
  /** Called after a successful save of `saved`. */
  markSaved: (saved: ProjectDocument) => void;
  /** Replaces everything (e.g. after restoring a version); clears history. */
  reset: (doc: ProjectDocument) => void;
}

export function selectedItemIds(selection: Selection): string[] {
  return selection.type === "items" ? selection.ids : [];
}

/** Drops selected ids that no longer exist in the document. */
function reconcile(selection: Selection, doc: ProjectDocument): Selection {
  if (selection.type === "items") {
    const present = new Set(doc.items.map((i) => i.id));
    const ids = selection.ids.filter((id) => present.has(id));
    return ids.length > 0 ? { type: "items", ids } : NO_SELECTION;
  }
  if (selection.type === "wall") return selection.index < doc.room.vertices.length ? selection : NO_SELECTION;
  if (selection.type === "opening") {
    return doc.room.openings.some((o) => o.id === selection.id) ? selection : NO_SELECTION;
  }
  return selection;
}

export function createEditorStore(initial: ProjectDocument) {
  return createStore<EditorState>()((set, get) => ({
    doc: initial,
    savedDoc: initial,
    past: [],
    future: [],
    selection: NO_SELECTION,
    clipboard: [],

    apply(change, selection) {
      const { doc, past } = get();
      const next = change(doc);
      if (next === doc) {
        if (selection) set({ selection: reconcile(selection, doc) });
        return;
      }
      set({
        doc: next,
        past: [...past, doc].slice(-HISTORY_LIMIT),
        future: [],
        selection: reconcile(selection ?? get().selection, next),
      });
    },

    undo() {
      const { past, doc, future, selection } = get();
      const prev = past.at(-1);
      if (!prev) return;
      set({ doc: prev, past: past.slice(0, -1), future: [doc, ...future], selection: reconcile(selection, prev) });
    },

    redo() {
      const { past, doc, future, selection } = get();
      const next = future[0];
      if (!next) return;
      set({ doc: next, past: [...past, doc], future: future.slice(1), selection: reconcile(selection, next) });
    },

    select(selection) {
      set({ selection: reconcile(selection, get().doc) });
    },

    copy() {
      const ids = new Set(selectedItemIds(get().selection));
      if (ids.size === 0) return;
      set({ clipboard: get().doc.items.filter((i) => ids.has(i.id)) });
    },

    paste() {
      const { clipboard } = get();
      if (clipboard.length === 0) return;
      const copies = cloneItems(clipboard, PASTE_OFFSET);
      get().apply((d) => addItems(d, copies), { type: "items", ids: copies.map((c) => c.id) });
      // Pasting again offsets further from the previous paste.
      set({ clipboard: copies });
    },

    duplicate() {
      const ids = selectedItemIds(get().selection);
      if (ids.length === 0) return;
      const { doc, newIds } = duplicateItems(get().doc, ids, PASTE_OFFSET);
      get().apply(() => doc, { type: "items", ids: newIds });
    },

    deleteSelection() {
      const ids = selectedItemIds(get().selection);
      if (ids.length === 0) return;
      get().apply((d) => removeItems(d, ids), NO_SELECTION);
    },

    rotateSelection(degrees) {
      const ids = selectedItemIds(get().selection);
      if (ids.length === 0) return;
      get().apply((d) => rotateItems(d, ids, degrees));
    },

    markSaved(saved) {
      set({ savedDoc: saved });
    },

    reset(doc) {
      set({ doc, savedDoc: doc, past: [], future: [], selection: NO_SELECTION });
    },
  }));
}

export type EditorStore = ReturnType<typeof createEditorStore>;
