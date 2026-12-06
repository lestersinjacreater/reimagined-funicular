"use client";

import { useRef } from "react";
import type { TourDoc } from "@/features/content/schema";
import type { Pt } from "@/features/geometry/plan";

type Props = {
  doc: TourDoc;
  headings?: Record<string, number | null>;
  selectedSpotId?: string | null;
  /** Current view direction in the selected spot's photo (deg). */
  viewYaw?: number | null;
  picking?: boolean;
  pending?: Pt | null;
  onPick?: (p: Pt) => void;
  onSelectSpot?: (id: string) => void;
};

const PAD = 1;

/** Nearest point on any room wall, if one is within `max` metres. */
export function snapToWall(doc: TourDoc, p: Pt, max = 0.4): Pt {
  let best: Pt = p;
  let bestD = max;
  for (const r of doc.plan.rooms) {
    const edges: [Pt, Pt][] = [
      [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }],
      [{ x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.d }],
      [{ x: r.x, y: r.y + r.d }, { x: r.x + r.w, y: r.y + r.d }],
      [{ x: r.x, y: r.y }, { x: r.x, y: r.y + r.d }],
    ];
    for (const [a, b] of edges) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
      const q = { x: a.x + t * dx, y: a.y + t * dy };
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
  }
  return { x: Math.round(best.x * 100) / 100, y: Math.round(best.y * 100) / 100 };
}

/** The floor plan, in metres. Click to pick points when asked. */
export function PlanCanvas({
  doc,
  headings = {},
  selectedSpotId,
  viewYaw = null,
  picking = false,
  pending = null,
  onPick,
  onSelectSpot,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const { rooms, doors } = doc.plan;

  const xs = [...rooms.flatMap((r) => [r.x, r.x + r.w]), ...doc.spots.map((s) => s.x), ...doors.map((d) => d.x)];
  const ys = [...rooms.flatMap((r) => [r.y, r.y + r.d]), ...doc.spots.map((s) => s.y), ...doors.map((d) => d.y)];
  const minX = Math.floor(Math.min(0, ...xs)) - PAD;
  const minY = Math.floor(Math.min(0, ...ys)) - PAD;
  const maxX = Math.ceil(Math.max(6, ...xs)) + PAD;
  const maxY = Math.ceil(Math.max(4, ...ys)) + PAD;
  const width = maxX - minX;
  const height = maxY - minY;
  const text = Math.max(0.25, Math.min(width, height) / 24);

  const toPlan = (event: React.MouseEvent): Pt | null => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100 };
  };

  const selected = doc.spots.find((s) => s.id === selectedSpotId);
  const heading = selected ? headings[selected.id] ?? null : null;
  const doorById = new Map(doors.map((d) => [d.id, d]));
  const spotById = new Map(doc.spots.map((s) => [s.id, s]));

  const grid = [];
  for (let x = minX; x <= maxX; x++) grid.push(<line key={`x${x}`} x1={x} y1={minY} x2={x} y2={maxY} />);
  for (let y = minY; y <= maxY; y++) grid.push(<line key={`y${y}`} x1={minX} y1={y} x2={maxX} y2={y} />);

  return (
    <svg
      ref={svgRef}
      className={picking ? "plan is-picking" : "plan"}
      viewBox={`${minX} ${minY} ${width} ${height}`}
      data-testid="plan"
      onClick={(event) => {
        if (!picking || !onPick) return;
        const p = toPlan(event);
        if (p) onPick(p);
      }}
    >
      <g className="plan__grid">{grid}</g>
      {rooms.map((r) => (
        <g key={r.id}>
          <rect className="plan__room" x={r.x} y={r.y} width={r.w} height={r.d} />
          <text className="plan__room-name" x={r.x + 0.15} y={r.y + text * 1.2} fontSize={text}>
            {r.name} · {Math.round(r.w * r.d * 10) / 10} m²
          </text>
        </g>
      ))}
      {doc.connections.map((c) => {
        const a = spotById.get(c.a);
        const b = spotById.get(c.b);
        if (!a || !b) return null;
        const via = c.via ? doorById.get(c.via) : undefined;
        const points = [a, ...(via ? [via] : []), b].map((p) => `${p.x},${p.y}`).join(" ");
        return <polyline key={`${c.a}-${c.b}`} className="plan__link" points={points} fill="none" />;
      })}
      {doors.map((d) => (
        <circle key={d.id} className="plan__door" cx={d.x} cy={d.y} r={text * 0.4}>
          <title>{d.label}</title>
        </circle>
      ))}
      {selected &&
        selected.landmarks.map((l) => (
          <g key={l.id}>
            <line className="plan__ray" x1={selected.x} y1={selected.y} x2={l.x} y2={l.y} />
            <circle className="plan__landmark" cx={l.x} cy={l.y} r={text * 0.3} />
          </g>
        ))}
      {selected && heading !== null && (
        <path
          className="plan__cone"
          d={`M0 0 L${-0.8} ${-1.5} A1.7 1.7 0 0 1 ${0.8} ${-1.5} Z`}
          transform={`translate(${selected.x} ${selected.y}) rotate(${heading + (viewYaw ?? 0)})`}
        />
      )}
      {doc.spots.map((s) => (
        <g key={s.id}>
          <circle
            className={s.id === selectedSpotId ? "plan__spot is-selected" : "plan__spot"}
            cx={s.x}
            cy={s.y}
            r={text * 0.55}
            data-spot={s.id}
            onClick={(event) => {
              if (picking || !onSelectSpot) return;
              event.stopPropagation();
              onSelectSpot(s.id);
            }}
          />
          <text className="plan__spot-name" x={s.x + text * 0.8} y={s.y + text * 0.35} fontSize={text * 0.85}>
            {s.name}
          </text>
        </g>
      ))}
      {pending && <circle cx={pending.x} cy={pending.y} r={text * 0.45} fill="var(--amber)" />}
    </svg>
  );
}
