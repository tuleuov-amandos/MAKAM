"use client";

import { frontPanels, itemFinishes, type Finish } from "@makam/cabinet-library";
import { boundsOf, type PlacedItem, type Point, type ProjectFinishes } from "@makam/domain";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { useStore } from "zustand";
import { roomGeometry, utilityMarkers, type WallPiece } from "./scene-geometry";
import { selectedItemIds, type EditorStore } from "./store";

/**
 * 3D view of the project, built from the same document as the 2D plan, so the
 * two are always in sync. World units are metres: the scene is drawn in plan
 * millimetres inside a group scaled by 0.001. Plan (x, y) → world (x, z),
 * height above the floor → world y.
 *
 * The cabinet construction shown here (panel and front thickness, handles) is
 * a visual approximation. Real parts come from the calculation engine (Этап 3).
 */
const VISUAL_PANEL = 16;
const VISUAL_FRONT = 18;
const MM = 0.001;

const COLORS = {
  background: "#f3f1ec",
  floor: "#e6dfd3",
  wall: "#f7f5f0",
  glass: "#a9cbe0",
  box: "#e8d9bd",
  appliance: "#dcdfe2",
  handle: "#5f6266",
  selected: "#c9822b",
  problem: "#d23b2f",
  utility: "#d97b2b",
};

export default function Scene3D({ store, problemIds }: { store: EditorStore; problemIds: ReadonlySet<string> }) {
  const doc = useStore(store, (s) => s.doc);
  const selection = useStore(store, (s) => s.selection);
  const selected = useMemo(() => new Set(selectedItemIds(selection)), [selection]);
  const b = boundsOf(doc.room.vertices);
  const center: [number, number, number] = [((b.minX + b.maxX) / 2) * MM, 0.9, ((b.minY + b.maxY) / 2) * MM];
    const height = doc.room.height;
  const radius = (Math.hypot(b.maxX - b.minX, b.maxY - b.minY, height) / 2) * MM;
  const [fitKey, setFitKey] = useState(0);

  function onSelect(id: string, additive: boolean) {
    const s = store.getState();
    const ids = selectedItemIds(s.selection);
    s.select({ type: "items", ids: additive ? (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]) : [id] });
  }

  return (
    <div className="absolute inset-0" data-testid="scene-3d" data-items={doc.items.length}>
      <button
        type="button"
        className="absolute top-2 right-2 z-10 rounded-md border bg-card/90 px-2 py-1 text-xs shadow-sm hover:bg-card"
        onClick={() => setFitKey((k) => k + 1)}
        data-testid="fit-3d"
      >
        Вписать
      </button>
      <Canvas
        frameloop="demand"
        camera={{ fov: 45, near: 0.05, far: 200 }}
        onPointerMissed={(e) => {
          if (e.button === 0) store.getState().select({ type: "none" });
        }}
      >
        <color attach="background" args={[COLORS.background]} />
        <hemisphereLight args={["#ffffff", "#bfb4a4", 1.1]} />
        <directionalLight position={[center[0] + 3, 6, center[2] + 4]} intensity={1.4} />
        <directionalLight position={[center[0] - 4, 3, center[2] - 2]} intensity={0.35} />
        <Controls target={center} radius={radius} fitKey={fitKey} />
        <group scale={MM}>
          <Room store={store} />
          {doc.items.map((item) => (
            <Item
              key={item.id}
              item={item}
              defaults={doc.finishes}
              selected={selected.has(item.id)}
              problem={problemIds.has(item.id)}
              onSelect={onSelect}
            />
          ))}
        </group>
      </Canvas>
    </div>
  );
}

/**
 * Orbit around the room: left drag rotates, right drag pans, wheel zooms.
 * The camera frames the whole room (a sphere of `radius` around `target`) for
 * the current aspect ratio, and re-frames on resize until the user moves it;
 * "Вписать" (fitKey) frames it again.
 */
function Controls({ target, radius, fitKey }: { target: [number, number, number]; radius: number; fitKey: number }) {
  const { camera, gl, invalidate, size } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  const userMoved = useRef(false);
  const [tx, ty, tz] = target;

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.maxPolarAngle = Math.PI / 2 - 0.02; // never below the floor
    controls.minDistance = 0.4;
    controls.maxDistance = 40;
    const onChange = () => invalidate();
    const onStart = () => void (userMoved.current = true);
    controls.addEventListener("change", onChange);
    controls.addEventListener("start", onStart);
    controlsRef.current = controls;
    return () => {
      controls.removeEventListener("change", onChange);
      controls.removeEventListener("start", onStart);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, invalidate]);

  // A new fit request clears "the user moved the camera".
  useEffect(() => {
    userMoved.current = false;
  }, [fitKey]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls || !(camera instanceof THREE.PerspectiveCamera) || userMoved.current) return;
    const aspect = size.width / Math.max(size.height, 1);
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const distance = (radius / Math.sin(Math.min(vHalf, hHalf))) * 0.9;
    // View from the front-right, above the worktop.
    const dir = new THREE.Vector3(0.3, 0.75, 1).normalize();
    camera.position.set(tx + dir.x * distance, ty + dir.y * distance, tz + dir.z * distance);
    controls.target.set(tx, ty, tz);
    controls.update();
    invalidate();
  }, [camera, size.width, size.height, radius, tx, ty, tz, fitKey, invalidate]);

  return null;
}

function Room({ store }: { store: EditorStore }) {
  const room = useStore(store, (s) => s.doc.room);
  const geometry = useMemo(() => roomGeometry({ room }), [room]);
  const markers = useMemo(() => utilityMarkers({ room }), [room]);
  const floor = useMemo(() => floorGeometry(room.vertices), [room.vertices]);
  const wallGroups = useRef<(THREE.Group | null)[]>([]);
  const wallMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: COLORS.wall, side: THREE.DoubleSide }), []);

  // Hide the walls between the camera and the room so the inside stays visible.
  useFrame(({ camera }) => {
    for (const w of geometry.walls) {
      const g = wallGroups.current[w.index];
      if (!g) continue;
      const dx = camera.position.x - w.middle.x * MM;
      const dz = camera.position.z - w.middle.y * MM;
      g.visible = dx * w.outward.x + dz * w.outward.y <= 0;
    }
  });

  return (
    <>
      <mesh geometry={floor}>
        <meshStandardMaterial color={COLORS.floor} side={THREE.DoubleSide} />
      </mesh>
      {geometry.walls.map((w) => (
        <group key={w.index} ref={(g) => void (wallGroups.current[w.index] = g)}>
          {geometry.pieces
            .filter((p) => p.wallIndex === w.index)
            .map((p, i) => (
              <WallPrism key={i} piece={p} material={wallMaterial} />
            ))}
          {geometry.panes
            .filter((p) => p.wallIndex === w.index)
            .map((p, i) => (
              <mesh
                key={i}
                position={[p.center.x, (p.bottom + p.top) / 2, p.center.y]}
                rotation={[0, -Math.atan2(p.direction.y, p.direction.x), 0]}
              >
                <boxGeometry args={[p.width, p.top - p.bottom, 8]} />
                <meshStandardMaterial color={COLORS.glass} transparent opacity={0.45} />
              </mesh>
            ))}
        </group>
      ))}
      {markers.map((m) => (
        <mesh key={m.id} position={[m.position.x, m.height, m.position.y]}>
          <sphereGeometry args={[45, 16, 12]} />
          <meshStandardMaterial color={COLORS.utility} />
        </mesh>
      ))}
    </>
  );
}

function WallPrism({ piece, material }: { piece: WallPiece; material: THREE.Material }) {
  const geometry = useMemo(() => prismGeometry(piece.polygon, piece.bottom, piece.top), [piece]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material} />;
}

function Item({
  item,
  defaults,
  selected,
  problem,
  onSelect,
}: {
  item: PlacedItem;
  defaults: ProjectFinishes;
  selected: boolean;
  problem: boolean;
  onSelect: (id: string, additive: boolean) => void;
}) {
  const { width: w, depth: d, height: h } = item;
  const outline = selected ? COLORS.selected : problem ? COLORS.problem : null;
  return (
    <group
      position={[item.x, item.elevation, item.y]}
      rotation={[0, (-item.rotation * Math.PI) / 180, 0]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onSelect(item.id, e.nativeEvent.shiftKey);
      }}
    >
      {item.config ? (
        <CabinetBody item={item} config={item.config} defaults={defaults} />
      ) : (
        <mesh position={[0, h / 2, 0]}>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color={item.kind === "appliance" ? COLORS.appliance : COLORS.box} />
        </mesh>
      )}
      {outline && <Outline width={w + 8} height={h + 8} depth={d + 8} y={h / 2} color={outline} />}
    </group>
  );
}

function Outline({ width, height, depth, y, color }: { width: number; height: number; depth: number; y: number; color: string }) {
  const geometry = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(width, height, depth)), [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <lineSegments geometry={geometry} position={[0, y, 0]}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}

/**
 * A cabinet drawn as a carcass (sides, top, bottom, back, shelves) with its
 * fronts. Local axes: x across the width, z from back (−) to front (+).
 */
function CabinetBody({
  item,
  config,
  defaults,
}: {
  item: PlacedItem;
  config: NonNullable<PlacedItem["config"]>;
  defaults: ProjectFinishes;
}) {
  const { width: w, depth: d, height: h } = item;
  const finishes = itemFinishes(item, defaults);
  const carcass = useFinishMaterial(finishes.carcass);
  const front = useFinishMaterial(finishes.front);
  const T = Math.min(VISUAL_PANEL, w / 4, h / 4);
  const body = d - VISUAL_FRONT; // fronts sit inside the footprint depth
  const zc = -VISUAL_FRONT / 2; // centre of the carcass along z
  const innerW = Math.max(w - 2 * T, 1);
  const panels = frontPanels(item, config);
  const shelfYs = Array.from({ length: config.shelves }, (_, k) => T + ((h - 2 * T) * (k + 1)) / (config.shelves + 1));

  return (
    <>
      <Panel size={[T, h, body]} at={[-w / 2 + T / 2, h / 2, zc]} material={carcass} />
      <Panel size={[T, h, body]} at={[w / 2 - T / 2, h / 2, zc]} material={carcass} />
      <Panel size={[innerW, T, body]} at={[0, T / 2, zc]} material={carcass} />
      <Panel size={[innerW, T, body]} at={[0, h - T / 2, zc]} material={carcass} />
      <Panel size={[innerW, h - 2 * T, T]} at={[0, h / 2, -d / 2 + T / 2]} material={carcass} />
      {config.front !== "drawers" &&
        shelfYs.map((y, k) => <Panel key={k} size={[innerW, T, body - T]} at={[0, y, zc + T / 2]} material={carcass} />)}
      {panels.map((p, k) => (
        <group key={k}>
          <Panel
            size={[p.width, p.height, VISUAL_FRONT]}
            at={[-w / 2 + p.x + p.width / 2, p.z + p.height / 2, d / 2 - VISUAL_FRONT / 2]}
            material={front}
          />
          <mesh position={[-w / 2 + p.handle.x, p.handle.z, d / 2 + 8]}>
            <boxGeometry args={p.handle.vertical ? [12, Math.min(160, p.height * 0.5), 16] : [Math.min(160, p.width * 0.5), 12, 16]} />
            <meshStandardMaterial color={COLORS.handle} metalness={0.6} roughness={0.35} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function Panel({
  size,
  at,
  material,
}: {
  size: [number, number, number];
  at: [number, number, number];
  material: THREE.Material;
}) {
  return (
    <mesh position={at} material={material}>
      <boxGeometry args={size} />
    </mesh>
  );
}

const grainCache = new Map<string, THREE.Texture>();

/** Material for a finish; wood finishes get a procedural grain texture. */
function useFinishMaterial(finish: Finish): THREE.Material {
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: finish.color, roughness: finish.wood ? 0.75 : 0.55 });
    if (finish.wood) {
      m.map = grainTexture(finish.color);
      m.color.set("#ffffff");
    }
    return m;
  }, [finish.color, finish.wood]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

function grainTexture(color: string): THREE.Texture {
  const cached = grainCache.get(color);
  if (cached) return cached;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  // Deterministic pseudo-random streaks, so every render looks the same.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 70; i++) {
    const x = rand() * size;
    ctx.strokeStyle = `rgba(60, 35, 15, ${0.05 + rand() * 0.12})`;
    ctx.lineWidth = 0.5 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + rand() * 8 - 4, size / 3, x + rand() * 8 - 4, (2 * size) / 3, x + rand() * 6 - 3, size);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  grainCache.set(color, texture);
  return texture;
}

/** Floor polygon (may be concave, e.g. L-shaped) at height 0. */
function floorGeometry(vertices: readonly Point[]): THREE.BufferGeometry {
  const shape = new THREE.Shape(vertices.map((v) => new THREE.Vector2(v.x, v.y)));
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes.position!;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), 0, pos.getY(i));
  g.computeVertexNormals();
  return g;
}

/** A convex plan polygon extruded vertically from `bottom` to `top` (mm). */
function prismGeometry(polygon: readonly Point[], bottom: number, top: number): THREE.BufferGeometry {
  const v: number[] = [];
  const tri = (a: Point, ah: number, b: Point, bh: number, c: Point, ch: number) =>
    v.push(a.x, ah, a.y, b.x, bh, b.y, c.x, ch, c.y);
  const n = polygon.length;
  for (let i = 1; i < n - 1; i++) {
    tri(polygon[0]!, top, polygon[i]!, top, polygon[i + 1]!, top);
    tri(polygon[0]!, bottom, polygon[i + 1]!, bottom, polygon[i]!, bottom);
  }
  for (let i = 0; i < n; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % n]!;
    tri(a, bottom, b, bottom, b, top);
    tri(a, bottom, b, top, a, top);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}
