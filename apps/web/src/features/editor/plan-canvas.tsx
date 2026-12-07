"use client";

import {
  itemClearances,
  type ProjectDocument,
  add,
  boundsOf,
  itemCorners,
  moveRoomVertex,
  normalizeAngle,
  outerOutline,
  rotate,
  scale as scaleVec,
  snapItem,
  snapValue,
  toDegrees,
  updateItem,
  moveItems,
  wallsOf,
  type Opening,
  type PlacedItem,
  type Point,
  type SnapGuide,
  type Wall,
} from "@makam/domain";
import Konva from "konva";
import { useEffect, useMemo, useRef, useState } from "react";
import { Circle, Group, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import { useStore } from "zustand";
import { selectedItemIds, type EditorStore } from "./store";
import { clampScale, type Viewport } from "./viewport";

/** Snap distance on screen, converted to mm at the current zoom. */
const SNAP_PX = 12;

const COLORS = {
  floor: "#fbf8f3",
  grid: "#ece6dc",
  gridMajor: "#ddd4c6",
  wall: "#5d564d",
  wallSelected: "#c8913b",
  accent: "#c8913b",
  text: "#3a342d",
  dim: "#7a7064",
  error: "#d93b2b",
  window: "#cfe5f4",
  windowStroke: "#4a86b4",
  door: "#8a6a45",
  utility: "#e07b2a",
  front: "#3a342d",
};

const KIND_FILL: Record<PlacedItem["kind"], string> = {
  base: "#ead9bb",
  wall: "rgba(196, 214, 232, 0.55)",
  tall: "#dcc6a0",
  appliance: "#d6dde3",
  panel: "#cdbb9c",
};

/** Text angle along a direction, flipped so it never reads upside down. */
function readableAngle(dir: Point): number {
  const a = normalizeAngle(toDegrees(Math.atan2(dir.y, dir.x)));
  return a > 90 && a <= 270 ? a - 180 : a;
}

interface DragState {
  ids: string[];
  starts: Map<string, Point>;
}

interface Band {
  from: Point;
  to: Point;
  additive: boolean;
}

export interface PlanCanvasProps {
  store: EditorStore;
  viewport: Viewport;
  onViewportChange: (v: Viewport) => void;
  onSizeChange: (size: { width: number; height: number }) => void;
  /** Ids of items in a collision or outside the room (drawn red). */
  problemIds: ReadonlySet<string>;
  spacePressed: boolean;
}

export default function PlanCanvas({
  store,
  viewport,
  onViewportChange,
  onSizeChange,
  problemIds,
  spacePressed,
}: PlanCanvasProps) {
  const doc = useStore(store, (s) => s.doc);
  const selection = useStore(store, (s) => s.selection);
  const apply = useStore(store, (s) => s.apply);
  const select = useStore(store, (s) => s.select);

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<Point | null>(null);
  const pinchRef = useRef<{ distance: number; center: Point } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [band, setBand] = useState<Band | null>(null);

  const { room, items, view } = doc;
  const walls = useMemo(() => wallsOf(room), [room]);
  const outer = useMemo(() => outerOutline(room), [room]);
  const selectedIds = selectedItemIds(selection);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const k = 1 / viewport.scale; // mm per screen pixel

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const next = { width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) };
      setSize(next);
      onSizeChange(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [onSizeChange]);

  // Attach the transformer to the single selected item.
  useEffect(() => {
    const tr = transformerRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    const node = selectedIds.length === 1 ? stage.findOne(`#${selectedIds[0]}`) : undefined;
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, items]);

  const snapOptions = {
    gridSize: view.gridSize,
    snapToGrid: view.snapToGrid,
    snapToWalls: view.snapToWalls,
    snapToObjects: view.snapToObjects,
    threshold: SNAP_PX * k,
  };

  function worldPointer(): Point | null {
    return stageRef.current?.getRelativePointerPosition() ?? null;
  }

  // ---- item dragging -------------------------------------------------------

  function onItemDragStart(item: PlacedItem, e: Konva.KonvaEventObject<DragEvent>) {
    let ids = selectedIds;
    if (!selectedSet.has(item.id)) {
      ids = e.evt.shiftKey ? [...selectedIds, item.id] : [item.id];
      select({ type: "items", ids });
    }
    const starts = new Map<string, Point>();
    for (const i of items) if (ids.includes(i.id)) starts.set(i.id, { x: i.x, y: i.y });
    dragRef.current = { ids, starts };
  }

  function onItemDragMove(item: PlacedItem, e: Konva.KonvaEventObject<DragEvent>) {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const node = e.target;
    const proposed = { x: node.x(), y: node.y() };
    if (drag.ids.length === 1) {
      const others = items.filter((i) => i.id !== item.id);
      const snapped = snapItem(item, proposed, room, others, snapOptions);
      node.position({ x: snapped.x, y: snapped.y });
      node.rotation(snapped.rotation);
      setGuides(snapped.guides);
      return;
    }
    // Group: move rigidly, snapping the dragged item's position to the grid.
    const start = drag.starts.get(item.id)!;
    let dx = proposed.x - start.x;
    let dy = proposed.y - start.y;
    if (view.snapToGrid) {
      dx = snapValue(start.x + dx, view.gridSize) - start.x;
      dy = snapValue(start.y + dy, view.gridSize) - start.y;
    }
    for (const id of drag.ids) {
      const s = drag.starts.get(id)!;
      stage.findOne(`#${id}`)?.position({ x: s.x + dx, y: s.y + dy });
    }
    setGuides(view.snapToGrid ? [{ type: "grid" }] : []);
  }

  function onItemDragEnd(item: PlacedItem, e: Konva.KonvaEventObject<DragEvent>) {
    const drag = dragRef.current;
    dragRef.current = null;
    setGuides([]);
    if (!drag) return;
    const node = e.target;
    if (drag.ids.length === 1) {
      apply((d) => updateItem(d, item.id, { x: node.x(), y: node.y(), rotation: node.rotation() }));
      return;
    }
    const start = drag.starts.get(item.id)!;
    apply((d) => moveItems(d, drag.ids, node.x() - start.x, node.y() - start.y));
  }

  function onTransformEnd(item: PlacedItem, e: Konva.KonvaEventObject<Event>) {
    const node = e.target;
    const width = Math.max(1, Math.round(item.width * node.scaleX()));
    const depth = Math.max(1, Math.round(item.depth * node.scaleY()));
    node.scale({ x: 1, y: 1 });
    apply((d) => updateItem(d, item.id, { x: node.x(), y: node.y(), rotation: node.rotation(), width, depth }));
  }

  // ---- stage: selection band, pan, zoom -----------------------------------

  function isBackground(target: Konva.Node) {
    return target === stageRef.current || target.name() === "floor" || target.name() === "grid";
  }

  /** Two touches: their distance and midpoint in stage (screen) pixels. */
  function touchPair(evt: TouchEvent) {
    const [a, b] = [evt.touches[0], evt.touches[1]];
    const rect = stageRef.current?.container().getBoundingClientRect();
    if (!a || !b || !rect) return null;
    return {
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      center: { x: (a.clientX + b.clientX) / 2 - rect.left, y: (a.clientY + b.clientY) / 2 - rect.top },
    };
  }

  function onStagePointerDown(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if ("touches" in e.evt && e.evt.touches.length >= 2) {
      // Pinch zoom: stop any drag or selection band the first finger started.
      Konva.stages.forEach((st) => st.find(".item").forEach((n) => n.isDragging() && n.stopDrag()));
      setBand(null);
      pinchRef.current = touchPair(e.evt);
      return;
    }
    const evt = e.evt as MouseEvent;
    const button = "button" in evt ? evt.button : 0;
    if (button === 1 || button === 2 || (button === 0 && spacePressed)) {
      e.evt.preventDefault();
      panRef.current = stageRef.current?.getPointerPosition() ?? null;
      return;
    }
    if (button !== 0 || !isBackground(e.target)) return;
    const p = worldPointer();
    if (p) setBand({ from: p, to: p, additive: Boolean(evt.shiftKey) });
  }

  function onStagePointerMove(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if (pinchRef.current && "touches" in e.evt && e.evt.touches.length >= 2) {
      e.evt.preventDefault();
      const now = touchPair(e.evt);
      if (!now || pinchRef.current.distance === 0) return;
      const prev = pinchRef.current;
      const scale = clampScale(viewport.scale * (now.distance / prev.distance));
      // Keep the world point under the previous midpoint under the new midpoint.
      const world = { x: (prev.center.x - viewport.x) / viewport.scale, y: (prev.center.y - viewport.y) / viewport.scale };
      onViewportChange({ scale, x: now.center.x - world.x * scale, y: now.center.y - world.y * scale });
      pinchRef.current = now;
      return;
    }
    if (panRef.current) {
      const p = stageRef.current?.getPointerPosition();
      if (!p) return;
      onViewportChange({ ...viewport, x: viewport.x + p.x - panRef.current.x, y: viewport.y + p.y - panRef.current.y });
      panRef.current = p;
      return;
    }
    if (band) {
      const p = worldPointer();
      if (p) setBand({ ...band, to: p });
    }
  }

  function onStagePointerUp() {
    panRef.current = null;
    pinchRef.current = null;
    if (!band) return;
    const b = { minX: Math.min(band.from.x, band.to.x), maxX: Math.max(band.from.x, band.to.x), minY: Math.min(band.from.y, band.to.y), maxY: Math.max(band.from.y, band.to.y) };
    setBand(null);
    const isClick = (b.maxX - b.minX) / k < 4 && (b.maxY - b.minY) / k < 4;
    if (isClick) {
      if (!band.additive) select({ type: "none" });
      return;
    }
    const hit = items
      .filter((i) => {
        const ib = boundsOf(itemCorners(i));
        return ib.minX < b.maxX && ib.maxX > b.minX && ib.minY < b.maxY && ib.maxY > b.minY;
      })
      .map((i) => i.id);
    const ids = band.additive ? Array.from(new Set([...selectedIds, ...hit])) : hit;
    select(ids.length > 0 ? { type: "items", ids } : { type: "none" });
  }

  function onWheel(e: Konva.KonvaEventObject<WheelEvent>) {
    e.evt.preventDefault();
    const pointer = stageRef.current?.getPointerPosition();
    if (!pointer) return;
    const factor = Math.exp(-e.evt.deltaY * 0.0015);
    const scale = clampScale(viewport.scale * factor);
    const world = { x: (pointer.x - viewport.x) / viewport.scale, y: (pointer.y - viewport.y) / viewport.scale };
    onViewportChange({ scale, x: pointer.x - world.x * scale, y: pointer.y - world.y * scale });
  }

  function onItemPointerDown(item: PlacedItem, e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    const evt = e.evt as MouseEvent;
    if (("button" in evt && evt.button !== 0) || spacePressed) return;
    e.cancelBubble = true;
    if (evt.shiftKey) {
      const ids = selectedSet.has(item.id) ? selectedIds.filter((id) => id !== item.id) : [...selectedIds, item.id];
      select(ids.length > 0 ? { type: "items", ids } : { type: "none" });
    } else if (!selectedSet.has(item.id)) {
      select({ type: "items", ids: [item.id] });
    }
  }

  // ---- drawing helpers -----------------------------------------------------

  const roomBounds = boundsOf(outer);
  const gridLines = useMemo(() => {
    if (!view.showGrid) return [];
    // Never draw lines closer than 8 px apart: use a multiple of the grid size.
    let step = view.gridSize;
    while (step * viewport.scale < 8) step *= 2;
    const pad = 2000;
    const minX = Math.floor((roomBounds.minX - pad) / step) * step;
    const maxX = Math.ceil((roomBounds.maxX + pad) / step) * step;
    const minY = Math.floor((roomBounds.minY - pad) / step) * step;
    const maxY = Math.ceil((roomBounds.maxY + pad) / step) * step;
    const lines: { points: number[]; major: boolean }[] = [];
    for (let x = minX; x <= maxX; x += step) lines.push({ points: [x, minY, x, maxY], major: x % 1000 === 0 });
    for (let y = minY; y <= maxY; y += step) lines.push({ points: [minX, y, maxX, y], major: y % 1000 === 0 });
    return lines;
  }, [view.showGrid, view.gridSize, viewport.scale, roomBounds.minX, roomBounds.maxX, roomBounds.minY, roomBounds.maxY]);

  const snappedWall = guides.find((g): g is Extract<SnapGuide, { type: "wall" }> => g.type === "wall");
  const snappedItems = new Set(guides.flatMap((g) => (g.type === "object" ? [g.itemId] : [])));
  const fontSize = 12 * k;
  const single = selectedIds.length === 1 ? items.find((i) => i.id === selectedIds[0]) : undefined;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none"
      data-testid="plan-canvas"
      onContextMenu={(e) => e.preventDefault()}
      style={{ cursor: spacePressed ? "grab" : "default" }}
    >
      {size.width > 0 && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
          x={viewport.x}
          y={viewport.y}
          onMouseDown={onStagePointerDown}
          onTouchStart={onStagePointerDown}
          onMouseMove={onStagePointerMove}
          onTouchMove={onStagePointerMove}
          onMouseUp={onStagePointerUp}
          onTouchEnd={onStagePointerUp}
          onWheel={onWheel}
        >
          <Layer listening={false}>
            {gridLines.map((l, i) => (
              <Line
                key={i}
                points={l.points}
                stroke={l.major ? COLORS.gridMajor : COLORS.grid}
                strokeWidth={1}
                strokeScaleEnabled={false}
              />
            ))}
          </Layer>
          <Layer>
            <Line
              name="floor"
              points={room.vertices.flatMap((p) => [p.x, p.y])}
              closed
              fill={COLORS.floor}
              opacity={0.85}
            />
            {walls.map((w) => (
              <WallShape
                key={w.index}
                wall={w}
                outerStart={outer[w.index]!}
                outerEnd={outer[(w.index + 1) % outer.length]!}
                selected={selection.type === "wall" && selection.index === w.index}
                highlighted={snappedWall?.wallIndex === w.index}
                onSelect={() => select({ type: "wall", index: w.index })}
              />
            ))}
            {room.openings.map((o) => {
              const wall = walls[o.wallIndex];
              return wall ? (
                <OpeningShape
                  key={o.id}
                  opening={o}
                  wall={wall}
                  thickness={room.wallThickness}
                  k={k}
                  selected={selection.type === "opening" && selection.id === o.id}
                  onSelect={() => select({ type: "opening", id: o.id })}
                />
              ) : null;
            })}
            {walls.map((w) => (
              <WallDimension key={`d${w.index}`} wall={w} offset={room.wallThickness + 18 * k} k={k} />
            ))}
          </Layer>
          <Layer>
            {items.map((item) => {
              const selected = selectedSet.has(item.id);
              const problem = problemIds.has(item.id);
              const isWallCabinet = item.kind === "wall";
              return (
                <Group
                  key={item.id}
                  id={item.id}
                  name="item"
                  x={item.x}
                  y={item.y}
                  rotation={item.rotation}
                  draggable={!spacePressed}
                  onMouseDown={(e) => onItemPointerDown(item, e)}
                  onTouchStart={(e) => onItemPointerDown(item, e)}
                  onDragStart={(e) => onItemDragStart(item, e)}
                  onDragMove={(e) => onItemDragMove(item, e)}
                  onDragEnd={(e) => onItemDragEnd(item, e)}
                  onTransformEnd={(e) => onTransformEnd(item, e)}
                >
                  <Rect
                    x={-item.width / 2}
                    y={-item.depth / 2}
                    width={item.width}
                    height={item.depth}
                    fill={KIND_FILL[item.kind]}
                    stroke={problem ? COLORS.error : selected || snappedItems.has(item.id) ? COLORS.accent : COLORS.wall}
                    strokeWidth={selected || problem ? 2 : 1}
                    strokeScaleEnabled={false}
                    dash={isWallCabinet ? [6, 4] : undefined}
                  />
                  {/* Front edge marker: the side the doors face. */}
                  <Line
                    points={[-item.width / 2, item.depth / 2, item.width / 2, item.depth / 2]}
                    stroke={COLORS.front}
                    strokeWidth={3}
                    strokeScaleEnabled={false}
                    listening={false}
                  />
                  <Text
                    x={-item.width / 2}
                    // Wall cabinets are labelled at their back, base cabinets at their
                    // front, so the labels of a wall cabinet above a base one do not overlap.
                    y={isWallCabinet ? -item.depth / 2 + 0.3 * fontSize : item.depth / 2 - 2.5 * fontSize}
                    width={item.width}
                    align="center"
                    text={`${item.name}\n${item.width}×${item.depth}`}
                    fontSize={fontSize}
                    lineHeight={1.1}
                    fill={COLORS.text}
                    listening={false}
                    wrap="none"
                    ellipsis
                  />
                </Group>
              );
            })}
            <Transformer
              ref={transformerRef}
              rotationSnaps={[0, 90, 180, 270]}
              rotationSnapTolerance={6}
              keepRatio={false}
              flipEnabled={false}
              ignoreStroke
              enabledAnchors={["middle-left", "middle-right", "top-center", "bottom-center"]}
              anchorSize={9}
              borderStroke={COLORS.accent}
              anchorStroke={COLORS.accent}
              boundBoxFunc={(oldBox, newBox) =>
                Math.abs(newBox.width) < 50 * viewport.scale || Math.abs(newBox.height) < 50 * viewport.scale
                  ? oldBox
                  : newBox
              }
            />
            {selection.type === "wall" && (
              <VertexHandles
                indices={[selection.index, (selection.index + 1) % room.vertices.length]}
                vertices={room.vertices}
                k={k}
                onMove={(index, to) => {
                  const p = view.snapToGrid ? { x: snapValue(to.x, view.gridSize), y: snapValue(to.y, view.gridSize) } : to;
                  return p;
                }}
                onCommit={(index, to) => {
                  const next = moveRoomVertex(room, index, to);
                  if (!next) return false;
                  apply((d) => ({ ...d, room: next }));
                  return true;
                }}
              />
            )}
          </Layer>
          <Layer listening={false}>
            {single && <Clearances item={single} doc={doc} k={k} />}
            {band && (
              <Rect
                x={Math.min(band.from.x, band.to.x)}
                y={Math.min(band.from.y, band.to.y)}
                width={Math.abs(band.to.x - band.from.x)}
                height={Math.abs(band.to.y - band.from.y)}
                fill="rgba(200, 145, 59, 0.08)"
                stroke={COLORS.accent}
                strokeWidth={1}
                dash={[4, 4]}
                strokeScaleEnabled={false}
              />
            )}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

function WallShape({
  wall,
  outerStart,
  outerEnd,
  selected,
  highlighted,
  onSelect,
}: {
  wall: Wall;
  outerStart: Point;
  outerEnd: Point;
  selected: boolean;
  highlighted: boolean;
  onSelect: () => void;
}) {
  return (
    <Line
      name="wall"
      points={[wall.start.x, wall.start.y, wall.end.x, wall.end.y, outerEnd.x, outerEnd.y, outerStart.x, outerStart.y]}
      closed
      fill={selected || highlighted ? COLORS.wallSelected : COLORS.wall}
      onMouseDown={(e) => {
        if ((e.evt as MouseEvent).button !== 0) return;
        e.cancelBubble = true;
        onSelect();
      }}
      onTap={onSelect}
    />
  );
}

function OpeningShape({
  opening,
  wall,
  thickness,
  k,
  selected,
  onSelect,
}: {
  opening: Opening;
  wall: Wall;
  thickness: number;
  k: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const p1 = add(wall.start, scaleVec(wall.direction, opening.offset));
  const p2 = add(wall.start, scaleVec(wall.direction, opening.offset + opening.width));
  const out = scaleVec(wall.inwardNormal, -thickness);
  const quad = [p1, p2, add(p2, out), add(p1, out)].flatMap((p) => [p.x, p.y]);
  const handlers = {
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => {
      if (e.evt.button !== 0) return;
      e.cancelBubble = true;
      onSelect();
    },
    onTap: onSelect,
  };
  const stroke = selected ? COLORS.accent : undefined;

  if (opening.kind === "utility") {
    const c = add(add(p1, scaleVec(wall.direction, opening.width / 2)), scaleVec(wall.inwardNormal, 60));
    return (
      <Group {...handlers}>
        <Circle x={c.x} y={c.y} radius={Math.max(40, 6 * k)} fill={COLORS.utility} stroke={stroke ?? "#fff"} strokeWidth={2} strokeScaleEnabled={false} />
        <Text
          x={c.x + 50 + 4 * k}
          y={c.y - 6 * k}
          text={opening.label || "Точка"}
          fontSize={11 * k}
          fill={COLORS.text}
          listening={false}
        />
      </Group>
    );
  }

  if (opening.kind === "window") {
    const m1 = add(p1, scaleVec(out, 0.5));
    const m2 = add(p2, scaleVec(out, 0.5));
    return (
      <Group {...handlers}>
        <Line points={quad} closed fill={COLORS.window} stroke={stroke ?? COLORS.windowStroke} strokeWidth={selected ? 2 : 1} strokeScaleEnabled={false} />
        <Line points={[m1.x, m1.y, m2.x, m2.y]} stroke={COLORS.windowStroke} strokeWidth={1} strokeScaleEnabled={false} />
      </Group>
    );
  }

  // Door: a gap in the wall, the leaf and its swing into the room.
  const r = opening.width;
  const arc: number[] = [];
  for (let s = 0; s <= 16; s++) {
    const t = ((Math.PI / 2) * s) / 16;
    const p = add(p1, add(scaleVec(wall.direction, Math.cos(t) * r), scaleVec(wall.inwardNormal, Math.sin(t) * r)));
    arc.push(p.x, p.y);
  }
  const leafEnd = add(p1, scaleVec(wall.inwardNormal, r));
  return (
    <Group {...handlers}>
      <Line points={quad} closed fill={COLORS.floor} stroke={stroke ?? COLORS.door} strokeWidth={selected ? 2 : 1} strokeScaleEnabled={false} />
      <Line points={arc} stroke={COLORS.door} strokeWidth={1} dash={[4, 3]} strokeScaleEnabled={false} />
      <Line points={[p1.x, p1.y, leafEnd.x, leafEnd.y]} stroke={COLORS.door} strokeWidth={2} strokeScaleEnabled={false} />
    </Group>
  );
}

/** Wall length dimension line outside the wall, with ticks and the value in mm. */
function WallDimension({ wall, offset, k }: { wall: Wall; offset: number; k: number }) {
  const o = scaleVec(wall.inwardNormal, -offset);
  const a = add(wall.start, o);
  const b = add(wall.end, o);
  const tick = scaleVec(wall.inwardNormal, 5 * k);
  const mid = add(scaleVec(add(a, b), 0.5), scaleVec(wall.inwardNormal, -9 * k));
  const width = 200 * k;
  return (
    <Group listening={false}>
      <Line points={[a.x, a.y, b.x, b.y]} stroke={COLORS.dim} strokeWidth={1} strokeScaleEnabled={false} />
      {[a, b].map((p, i) => (
        <Line key={i} points={[p.x - tick.x, p.y - tick.y, p.x + tick.x, p.y + tick.y]} stroke={COLORS.dim} strokeWidth={1} strokeScaleEnabled={false} />
      ))}
      <Text
        x={mid.x}
        y={mid.y}
        offsetX={width / 2}
        offsetY={6 * k}
        width={width}
        align="center"
        rotation={readableAngle(wall.direction)}
        text={String(Math.round(wall.length))}
        fontSize={11 * k}
        fill={COLORS.dim}
      />
    </Group>
  );
}

/**
 * Distances from the selected item's sides to the walls, measured
 * perpendicular to each side from its midpoint.
 */
/**
 * Free distances from the selected item's sides to the nearest wall or
 * neighbouring cabinet at the same height (see itemClearances).
 */
function Clearances({ item, doc, k }: { item: PlacedItem; doc: ProjectDocument; k: number }) {
  const width = 120 * k;
  return (
    <Group>
      {itemClearances(item, doc.room, doc.items).map((c) => {
        const dir = { x: (c.to.x - c.from.x) / c.distance, y: (c.to.y - c.from.y) / c.distance };
        const mid = add(scaleVec(add(c.from, c.to), 0.5), scaleVec(rotate(dir, 90), 8 * k));
        const color = c.target === "item" ? COLORS.windowStroke : COLORS.accent;
        return (
          <Group key={c.side}>
            <Line points={[c.from.x, c.from.y, c.to.x, c.to.y]} stroke={color} strokeWidth={1} dash={[5, 4]} strokeScaleEnabled={false} />
            <Text
              x={mid.x}
              y={mid.y}
              offsetX={width / 2}
              offsetY={6 * k}
              width={width}
              align="center"
              rotation={readableAngle(dir)}
              text={String(Math.round(c.distance))}
              fontSize={11 * k}
              fill={color}
              fontStyle="bold"
            />
          </Group>
        );
      })}
    </Group>
  );
}

function VertexHandles({
  indices,
  vertices,
  k,
  onMove,
  onCommit,
}: {
  indices: number[];
  vertices: Point[];
  k: number;
  onMove: (index: number, to: Point) => Point;
  onCommit: (index: number, to: Point) => boolean;
}) {
  return (
    <>
      {indices.map((index) => {
        const v = vertices[index]!;
        return (
          <Circle
            key={index}
            x={v.x}
            y={v.y}
            radius={7 * k}
            fill="#fff"
            stroke={COLORS.accent}
            strokeWidth={2}
            strokeScaleEnabled={false}
            draggable
            onMouseDown={(e) => (e.cancelBubble = true)}
            onDragMove={(e) => e.target.position(onMove(index, e.target.position()))}
            onDragEnd={(e) => {
              if (!onCommit(index, e.target.position())) e.target.position(v);
            }}
          />
        );
      })}
    </>
  );
}
