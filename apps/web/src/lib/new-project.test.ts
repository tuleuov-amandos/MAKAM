import { validateProject } from "@makam/domain";
import { describe, expect, it } from "vitest";
import { newProjectDocument, ROOM_SHAPES, roomTemplateSchema, roomVertices } from "./new-project";

describe("new project", () => {
  it("every room shape's default sizes are valid", () => {
    for (const s of ROOM_SHAPES) {
      const t = roomTemplateSchema.parse({ type: s.id, ...Object.fromEntries(s.fields.map((f) => [f.key, f.value])) });
      expect(roomVertices(t).length).toBeGreaterThanOrEqual(4);
    }
  });

  it("explains impossible room sizes in Russian", () => {
    expect(() => roomVertices({ type: "l", width: 3000, depth: 3000, cutWidth: 3000, cutDepth: 1000 })).toThrow(
      /Вырезанный угол/,
    );
    expect(() =>
      roomVertices({ type: "u", width: 4000, depth: 3000, notchOffset: 2000, notchWidth: 2000, notchDepth: 800 }),
    ).toThrow(/Выступ должен оставлять стену/);
    expect(() =>
      roomVertices({ type: "u", width: 4000, depth: 3000, notchOffset: 1000, notchWidth: 1000, notchDepth: 3000 }),
    ).toThrow(/меньше глубины/);
    const tooSmall = roomTemplateSchema.safeParse({ type: "rectangle", width: 100, depth: 2500 });
    expect(tooSmall.success).toBe(false);
    expect(tooSmall.error?.issues[0]?.message).toBe("Не меньше 500 мм");
  });

  it("room and furniture are independent choices", () => {
    const room = { type: "rectangle" as const, width: 3600, depth: 3000 };
    expect(newProjectDocument(room, "none").doc.items).toEqual([]);
    const corner = newProjectDocument(room, "corner").doc;
    expect(corner.room.vertices).toEqual(newProjectDocument(room, "none").doc.room.vertices);
    expect(corner.items.length).toBeGreaterThan(0);
    expect(validateProject(corner)).toEqual([]);
  });
});
