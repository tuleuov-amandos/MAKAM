/**
 * Cutting layout by a guillotine heuristic (every cut goes from edge to edge
 * of the piece being cut, as on a panel saw). It is a heuristic: it gives a
 * workable layout quickly, NOT the minimum number of sheets.
 *
 * Method (docs/CUTTING.md):
 * 1. Parts are expanded by quantity and sorted: longer side first, then area.
 * 2. Usable area of a sheet = sheet minus `trim` on every edge.
 * 3. A part goes to the first open sheet that has room; within a sheet, to the
 *    free rectangle with the smallest leftover on its shorter side (best short
 *    side fit), in the orientation that fits best (rotation only if allowed).
 * 4. The free rectangle is cut in two along the shorter leftover axis; the saw
 *    kerf is taken from both new rectangles.
 * 5. If no open sheet has room, a new sheet is started; a part larger than an
 *    empty sheet is reported as not placed.
 *
 * All sizes are whole millimetres. x runs along the sheet length, y along its width.
 */

export interface SheetSpec {
  length: number;
  width: number;
  /** Trimmed off each sheet edge before cutting. */
  trim: number;
  /** Saw kerf. */
  kerf: number;
}

export interface CutPart {
  /** Identifies the part line (several pieces share a key). */
  key: string;
  label: string;
  /** Along the sheet length when not rotated. */
  length: number;
  width: number;
  quantity: number;
  /** False for materials with a grain direction (the part keeps its orientation). */
  rotatable: boolean;
}

export interface Placement {
  key: string;
  label: string;
  x: number;
  y: number;
  /** Size on the sheet: along x and along y. */
  length: number;
  width: number;
  rotated: boolean;
}

export interface SheetLayout {
  placements: Placement[];
  /** Area of the parts on this sheet, mm². */
  usedArea: number;
}

export interface CuttingResult {
  sheets: SheetLayout[];
  /** Pieces that do not fit on an empty sheet. */
  unplaced: { key: string; label: string; length: number; width: number; count: number }[];
  /** Area of all sheets, of the placed parts and the rest (trim, kerf, offcuts), mm². */
  sheetArea: number;
  usedArea: number;
  wasteArea: number;
  /** usedArea / sheetArea, 0…1 (0 with no sheets). */
  utilisation: number;
}

interface Rect {
  x: number;
  y: number;
  length: number;
  width: number;
}

interface Piece {
  key: string;
  label: string;
  length: number;
  width: number;
  rotatable: boolean;
}

function orientations(p: Piece): { length: number; width: number; rotated: boolean }[] {
  const list = [{ length: p.length, width: p.width, rotated: false }];
  if (p.rotatable && p.length !== p.width) list.push({ length: p.width, width: p.length, rotated: true });
  return list;
}

/** Best place for a piece among free rectangles: smallest short-side leftover, then long-side leftover. */
function bestFit(free: readonly Rect[], piece: Piece) {
  let best: { index: number; length: number; width: number; rotated: boolean; score: [number, number] } | null = null;
  free.forEach((r, index) => {
    for (const o of orientations(piece)) {
      if (o.length > r.length || o.width > r.width) continue;
      const dl = r.length - o.length;
      const dw = r.width - o.width;
      const score: [number, number] = [Math.min(dl, dw), Math.max(dl, dw)];
      if (!best || score[0] < best.score[0] || (score[0] === best.score[0] && score[1] < best.score[1])) {
        best = { index, ...o, score };
      }
    }
  });
  return best as { index: number; length: number; width: number; rotated: boolean } | null;
}

/** Splits `r` after placing a piece of `l × w` in its corner (shorter leftover axis rule). */
function split(r: Rect, l: number, w: number, kerf: number): Rect[] {
  const dl = r.length - l;
  const dw = r.width - w;
  let right: Rect;
  let below: Rect;
  if (dl < dw) {
    // Cut across the width first: the strip to the right is as wide as the piece.
    right = { x: r.x + l + kerf, y: r.y, length: dl - kerf, width: w };
    below = { x: r.x, y: r.y + w + kerf, length: r.length, width: dw - kerf };
  } else {
    right = { x: r.x + l + kerf, y: r.y, length: dl - kerf, width: r.width };
    below = { x: r.x, y: r.y + w + kerf, length: l, width: dw - kerf };
  }
  return [right, below].filter((n) => n.length > 0 && n.width > 0);
}

export function cutSheets(sheet: SheetSpec, parts: readonly CutPart[]): CuttingResult {
  const usable: Rect = { x: sheet.trim, y: sheet.trim, length: sheet.length - 2 * sheet.trim, width: sheet.width - 2 * sheet.trim };
  const pieces: Piece[] = parts
    .flatMap((p) => Array.from({ length: p.quantity }, () => ({ key: p.key, label: p.label, length: p.length, width: p.width, rotatable: p.rotatable })))
    .sort((a, b) => Math.max(b.length, b.width) - Math.max(a.length, a.width) || b.length * b.width - a.length * a.width);

  const sheets: (SheetLayout & { free: Rect[] })[] = [];
  const unplaced = new Map<string, CuttingResult["unplaced"][number]>();

  for (const piece of pieces) {
    let placed = false;
    for (const s of sheets) {
      const fit = bestFit(s.free, piece);
      if (!fit) continue;
      place(s, fit, piece);
      placed = true;
      break;
    }
    if (placed) continue;
    const empty = { placements: [], usedArea: 0, free: usable.length > 0 && usable.width > 0 ? [usable] : [] };
    const fit = bestFit(empty.free, piece);
    if (!fit) {
      const u = unplaced.get(piece.key) ?? { key: piece.key, label: piece.label, length: piece.length, width: piece.width, count: 0 };
      u.count += 1;
      unplaced.set(piece.key, u);
      continue;
    }
    sheets.push(empty);
    place(empty, fit, piece);
  }

  function place(s: SheetLayout & { free: Rect[] }, fit: { index: number; length: number; width: number; rotated: boolean }, piece: Piece) {
    const r = s.free[fit.index]!;
    s.placements.push({ key: piece.key, label: piece.label, x: r.x, y: r.y, length: fit.length, width: fit.width, rotated: fit.rotated });
    s.usedArea += fit.length * fit.width;
    s.free.splice(fit.index, 1, ...split(r, fit.length, fit.width, sheet.kerf));
  }

  const sheetArea = sheets.length * sheet.length * sheet.width;
  const usedArea = sheets.reduce((a, s) => a + s.usedArea, 0);
  return {
    sheets: sheets.map(({ placements, usedArea }) => ({ placements, usedArea })),
    unplaced: [...unplaced.values()],
    sheetArea,
    usedArea,
    wasteArea: sheetArea - usedArea,
    utilisation: sheetArea > 0 ? usedArea / sheetArea : 0,
  };
}
