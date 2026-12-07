import { add, scale } from "./geometry";
import type { PlacedItem, ProjectDocument } from "./project";
import { wallsOf } from "./room";
import { rotationFacingAwayFrom } from "./snapping";
import { blocksOpening, isInsideRoom, itemsCollide } from "./validation";

/**
 * First free spot for a new item: walking along each wall from its start in
 * `step` mm increments, the item is placed flush with the wall (back to the
 * wall, front into the room). A spot is free when the item is inside the room,
 * collides with no other item and blocks no window or door. Returns null when
 * no wall has room. This is a simple left-to-right scan, not an optimisation.
 */
export function findFreePlacement(
  doc: ProjectDocument,
  item: PlacedItem,
  step = 50,
): PlacedItem | null {
  for (const wall of wallsOf(doc.room)) {
    if (wall.length < item.width) continue;
    const rotation = rotationFacingAwayFrom(wall);
    for (
      let along = item.width / 2;
      along <= wall.length - item.width / 2 + 1e-9;
      along += step
    ) {
      const c = add(
        add(wall.start, scale(wall.direction, along)),
        scale(wall.inwardNormal, item.depth / 2),
      );
      const candidate = { ...item, x: c.x, y: c.y, rotation };
      if (!isInsideRoom(candidate, doc.room.vertices)) continue;
      if (doc.items.some((other) => itemsCollide(candidate, other))) continue;
      if (
        doc.room.openings.some(
          (o) => o.kind !== "utility" && blocksOpening(candidate, o, doc),
        )
      )
        continue;
      return candidate;
    }
  }
  return null;
}
