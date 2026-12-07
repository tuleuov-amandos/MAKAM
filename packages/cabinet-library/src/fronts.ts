import type { CabinetConfig, ItemKind, PlacedItem, ProjectFinishes } from "@makam/domain";
import { finishById, type Finish } from "./finishes";

/**
 * Visual gap between fronts and around them, in mm. It only makes separate
 * fronts visible in 3D; the real gap is a production parameter of the
 * calculation engine (Этап 3), not this constant.
 */
export const VISUAL_FRONT_GAP = 3;

/**
 * One front as drawn on the face of a cabinet, in the cabinet's front plane
 * as seen by a person standing in front of it: x from the left edge (0…width),
 * z from the bottom (0…height). Appearance only — not production sizes.
 */
export interface FrontPanel {
  kind: "door" | "drawer" | "lift";
  x: number;
  z: number;
  width: number;
  height: number;
  /** Side the door turns on (doors), or "top" for a lift-up front. */
  hinge: "left" | "right" | "top" | null;
  /** Where a handle is drawn: a conventional position, not a hardware rule. */
  handle: { x: number; z: number; vertical: boolean };
}

/** Relative height of a door handle by layer: high on base units, low on wall units. */
function doorHandleZ(kind: ItemKind, height: number): number {
  if (kind === "wall") return height * 0.12;
  if (kind === "tall") return height * 0.5;
  return height * 0.85;
}

/**
 * The part of a blind corner cabinet's face that has no front, in the same
 * coordinates as FrontPanel (x from the left as seen from the front); null for
 * an ordinary cabinet. The blind width is clamped so a front always remains.
 */
export function blindPart(item: Pick<PlacedItem, "width">, config: CabinetConfig): { x: number; width: number } | null {
  if (!config.blind) return null;
  const width = Math.max(0, Math.min(config.blind.width, item.width - 1));
  return { x: config.blind.side === "left" ? 0 : item.width - width, width };
}

/** Fronts on the face of a cabinet; a blind corner cabinet has them only beside its blind part. */
export function frontPanels(
  item: Pick<PlacedItem, "width" | "height" | "kind">,
  config: CabinetConfig,
  gap = VISUAL_FRONT_GAP,
): FrontPanel[] {
  const blind = blindPart(item, config);
  if (!blind) return facePanels(item.width, item.height, item.kind, config, gap);
  const shift = blind.x === 0 ? blind.width : 0;
  return facePanels(item.width - blind.width, item.height, item.kind, config, gap).map((p) => ({
    ...p,
    x: p.x + shift,
    handle: { ...p.handle, x: p.handle.x + shift },
  }));
}

function facePanels(w: number, h: number, kind: ItemKind, config: CabinetConfig, gap: number): FrontPanel[] {
  const inner = (size: number, n: number) => (size - gap * (n + 1)) / n;
  // A handle sits a little in from the free edge of a door.
  const edge = (width: number) => Math.min(40, width * 0.1);

  switch (config.front) {
    case "open":
      return [];
    case "door-left":
    case "door-right": {
      const hinge = config.front === "door-left" ? "left" : "right";
      const pw = inner(w, 1);
      const ph = inner(h, 1);
      const hx = hinge === "left" ? gap + pw - edge(pw) : gap + edge(pw);
      return [{ kind: "door", x: gap, z: gap, width: pw, height: ph, hinge, handle: { x: hx, z: gap + doorHandleZ(kind, ph), vertical: true } }];
    }
    case "double-door": {
      const pw = inner(w, 2);
      const ph = inner(h, 1);
      const hz = gap + doorHandleZ(kind, ph);
      return [
        { kind: "door", x: gap, z: gap, width: pw, height: ph, hinge: "left", handle: { x: gap + pw - edge(pw), z: hz, vertical: true } },
        {
          kind: "door",
          x: gap * 2 + pw,
          z: gap,
          width: pw,
          height: ph,
          hinge: "right",
          handle: { x: gap * 2 + pw + edge(pw), z: hz, vertical: true },
        },
      ];
    }
    case "lift-up": {
      const pw = inner(w, 1);
      const ph = inner(h, 1);
      return [{ kind: "lift", x: gap, z: gap, width: pw, height: ph, hinge: "top", handle: { x: w / 2, z: gap + ph * 0.1, vertical: false } }];
    }
    case "drawers": {
      const n = config.drawerCount;
      const pw = inner(w, 1);
      const ph = inner(h, n);
      // Drawers are listed from the top down, as a customer counts them.
      return Array.from({ length: n }, (_, i) => {
        const z = h - gap - (i + 1) * ph - i * gap;
        return { kind: "drawer" as const, x: gap, z, width: pw, height: ph, hinge: null, handle: { x: w / 2, z: z + ph * 0.75, vertical: false } };
      });
    }
  }
}

/** Finishes of an item: its own choice, else the project default. */
export function itemFinishes(
  item: Pick<PlacedItem, "config">,
  defaults: ProjectFinishes,
): { front: Finish; carcass: Finish } {
  return {
    front: finishById(item.config?.frontFinish ?? defaults.front),
    carcass: finishById(item.config?.carcassFinish ?? defaults.carcass),
  };
}
