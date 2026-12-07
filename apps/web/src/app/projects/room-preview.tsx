import { boundsOf, outerOutline, type PlacedItem, type ProjectDocument } from "@makam/domain";

const FILL: Record<PlacedItem["kind"], string> = {
  base: "#ead9bb",
  wall: "rgba(120, 160, 200, 0.18)",
  tall: "#dcc6a0",
  appliance: "#d6dde3",
  panel: "#cdbb9c",
};

/**
 * Small plan of a new project: walls, starting cabinets and the room's
 * overall size. Drawn in millimetres (the SVG viewBox), like the editor.
 */
export function RoomPreview({ doc }: { doc: ProjectDocument }) {
  const outer = outerOutline(doc.room);
  const inner = boundsOf(doc.room.vertices);
  const b = boundsOf(outer);
  const pad = 450;
  const viewBox = [b.minX - pad, b.minY - pad, b.maxX - b.minX + 2 * pad, b.maxY - b.minY + 2 * pad].join(" ");
  const font = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 22;
  const points = (ps: { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(" ");
  // Wall cabinets are drawn last, over the base cabinets, as on a real plan.
  const items = [...doc.items].sort((a, c) => Number(a.kind === "wall") - Number(c.kind === "wall"));

  return (
    <svg viewBox={viewBox} className="h-full w-full" role="img" aria-label="План помещения" data-testid="room-preview">
      <polygon points={points(outer)} fill="#5d564d" />
      <polygon points={points(doc.room.vertices)} fill="#fbf8f3" />
      {items.map((i) => (
        <g key={i.id} transform={`translate(${i.x} ${i.y}) rotate(${i.rotation})`}>
          <rect
            x={-i.width / 2}
            y={-i.depth / 2}
            width={i.width}
            height={i.depth}
            fill={FILL[i.kind]}
            stroke={i.kind === "wall" ? "#4a7fae" : "#5d564d"}
            strokeWidth={font / 8}
            strokeDasharray={i.kind === "wall" ? `${font / 2} ${font / 3}` : undefined}
          />
          {i.kind !== "wall" && (
            <line x1={-i.width / 2} y1={i.depth / 2} x2={i.width / 2} y2={i.depth / 2} stroke="#3a342d" strokeWidth={font / 4} />
          )}
        </g>
      ))}
      <text x={(inner.minX + inner.maxX) / 2} y={b.minY - font * 0.8} textAnchor="middle" fontSize={font} fill="#7a7064">
        {inner.maxX - inner.minX}
      </text>
      <text
        x={b.minX - font * 0.8}
        y={(inner.minY + inner.maxY) / 2}
        textAnchor="middle"
        fontSize={font}
        fill="#7a7064"
        transform={`rotate(-90 ${b.minX - font * 0.8} ${(inner.minY + inner.maxY) / 2})`}
      >
        {inner.maxY - inner.minY}
      </text>
    </svg>
  );
}
