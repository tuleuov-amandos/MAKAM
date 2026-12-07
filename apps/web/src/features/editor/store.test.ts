import { addItems, createEmptyProject, moveItems, type PlacedItem } from "@makam/domain";
import { describe, expect, it } from "vitest";
import { createEditorStore, HISTORY_LIMIT, NO_SELECTION } from "./store";

const box = (id: string, x: number): PlacedItem => ({
  id,
  catalogId: null,
  name: id,
  kind: "base",
  x,
  y: 280,
  rotation: 0,
  width: 600,
  depth: 560,
  height: 720,
  elevation: 100,
  config: null,
});

function setup() {
  return createEditorStore(addItems(createEmptyProject(), [box("a", 300), box("b", 900)]));
}

describe("editor store history", () => {
  it("undoes and redoes changes", () => {
    const s = setup();
    const start = s.getState().doc;
    s.getState().apply((d) => moveItems(d, ["a"], 100, 0));
    const moved = s.getState().doc;
    expect(moved.items[0]!.x).toBe(400);
    s.getState().undo();
    expect(s.getState().doc).toBe(start);
    s.getState().redo();
    expect(s.getState().doc).toBe(moved);
  });

  it("a new change clears the redo stack", () => {
    const s = setup();
    s.getState().apply((d) => moveItems(d, ["a"], 100, 0));
    s.getState().undo();
    s.getState().apply((d) => moveItems(d, ["b"], 0, 50));
    expect(s.getState().future).toHaveLength(0);
  });

  it("does not record no-op changes", () => {
    const s = setup();
    s.getState().apply((d) => d);
    expect(s.getState().past).toHaveLength(0);
  });

  it("limits history length", () => {
    const s = setup();
    for (let k = 0; k < HISTORY_LIMIT + 20; k++) s.getState().apply((d) => moveItems(d, ["a"], 1, 0));
    expect(s.getState().past).toHaveLength(HISTORY_LIMIT);
  });

  it("tracks unsaved changes against the saved document", () => {
    const s = setup();
    expect(s.getState().doc).toBe(s.getState().savedDoc);
    s.getState().apply((d) => moveItems(d, ["a"], 10, 0));
    expect(s.getState().doc).not.toBe(s.getState().savedDoc);
    s.getState().markSaved(s.getState().doc);
    expect(s.getState().doc).toBe(s.getState().savedDoc);
  });
});

describe("editor store selection and clipboard", () => {
  it("drops deleted items from the selection, also on undo", () => {
    const s = setup();
    s.getState().select({ type: "items", ids: ["a", "b"] });
    s.getState().deleteSelection();
    expect(s.getState().doc.items).toHaveLength(0);
    expect(s.getState().selection).toEqual(NO_SELECTION);
    s.getState().undo();
    expect(s.getState().doc.items).toHaveLength(2);
  });

  it("ignores unknown ids when selecting", () => {
    const s = setup();
    s.getState().select({ type: "items", ids: ["zzz"] });
    expect(s.getState().selection).toEqual(NO_SELECTION);
  });

  it("copies and pastes with an offset and selects the copies", () => {
    const s = setup();
    s.getState().select({ type: "items", ids: ["a"] });
    s.getState().copy();
    s.getState().paste();
    s.getState().paste();
    const items = s.getState().doc.items;
    expect(items).toHaveLength(4);
    expect(items[2]).toMatchObject({ x: 400, y: 380 });
    expect(items[3]).toMatchObject({ x: 500, y: 480 });
    expect(s.getState().selection).toEqual({ type: "items", ids: [items[3]!.id] });
  });

  it("duplicates in one undo step", () => {
    const s = setup();
    s.getState().select({ type: "items", ids: ["a", "b"] });
    s.getState().duplicate();
    expect(s.getState().doc.items).toHaveLength(4);
    s.getState().undo();
    expect(s.getState().doc.items).toHaveLength(2);
  });

  it("rotates the selection as one step", () => {
    const s = setup();
    s.getState().select({ type: "items", ids: ["b"] });
    s.getState().rotateSelection(90);
    expect(s.getState().doc.items[1]!.rotation).toBe(90);
    expect(s.getState().past).toHaveLength(1);
  });

  it("reset clears history", () => {
    const s = setup();
    s.getState().apply((d) => moveItems(d, ["a"], 10, 0));
    const doc = createEmptyProject();
    s.getState().reset(doc);
    expect(s.getState()).toMatchObject({ doc, savedDoc: doc, past: [], future: [] });
  });
});
