"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { PlanView, Stop } from "@/features/tour/model";

export type MiniMapHandle = { setYaw: (yaw: number) => void };

type Props = {
  plan: PlanView;
  stops: Stop[];
  currentId: string;
  onJump: (stopId: string) => void;
  ref?: Ref<MiniMapHandle>;
};

const PAD = 0.5; // metres around the plan
const CONE = 1.3; // length of the view cone, metres
const HALF = 32; // half the cone's angle, degrees

const rad = (deg: number) => (deg * Math.PI) / 180;
const conePath = (() => {
  const x = CONE * Math.sin(rad(HALF));
  const y = -CONE * Math.cos(rad(HALF));
  return `M0 0 L${-x} ${y} A${CONE} ${CONE} 0 0 1 ${x} ${y} Z`;
})();

/**
 * The floor plan with "you are here" and the way you're looking.
 * The cone is moved directly on the SVG as the buyer drags, so the
 * map never re-renders React 60 times a second.
 */
export function MiniMap({ plan, stops, currentId, onJump, ref }: Props) {
  const [open, setOpen] = useState(true);
  const coneRef = useRef<SVGGElement>(null);
  const yawRef = useRef(0);
  const current = stops.find((s) => s.id === currentId);

  const place = () => {
    const cone = coneRef.current;
    if (!cone || !current || current.heading === null) return;
    const bearing = current.heading + yawRef.current;
    cone.setAttribute(
      "transform",
      `translate(${current.x} ${current.y}) rotate(${bearing.toFixed(1)})`
    );
  };

  useImperativeHandle(ref, () => ({
    setYaw(yaw: number) {
      yawRef.current = yaw;
      place();
    },
  }));

  // Re-place the cone when the stop (and so its heading) changes.
  useEffect(place);

  const { minX, minY, maxX, maxY } = plan.bounds;
  const width = maxX - minX + PAD * 2;
  const height = maxY - minY + PAD * 2;
  const text = Math.max(0.22, Math.min(width, height) / 16);

  return (
    <aside className={open ? "minimap" : "minimap is-closed"} aria-label="Floor plan">
      <div className="minimap__head">
        {open && (
          <span className="minimap__compass" title="North">
            <span style={{ transform: `rotate(${-plan.northDeg}deg)` }}>
              <i aria-hidden="true">&#9650;</i>N
            </span>
          </span>
        )}
        <button
          type="button"
          className="minimap__toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Hide map" : "Map"}
        </button>
      </div>
      {open && (
        <svg
          className="minimap__svg"
          viewBox={`${minX - PAD} ${minY - PAD} ${width} ${height}`}
          role="img"
          aria-label="Floor plan of the property"
        >
          {plan.rooms.map((room) => (
            <g key={room.id}>
              <rect
                className={
                  current?.roomName === room.name
                    ? "minimap__room is-here"
                    : "minimap__room"
                }
                x={room.x}
                y={room.y}
                width={room.w}
                height={room.d}
              />
              <text
                className="minimap__label"
                x={room.x + room.w / 2}
                y={room.y + room.d - text * 0.6}
                fontSize={text}
                textAnchor="middle"
              >
                {room.name}
              </text>
            </g>
          ))}
          {plan.doors.map((door) => (
            <circle
              key={door.id}
              className="minimap__door"
              cx={door.x}
              cy={door.y}
              r={text * 0.45}
            />
          ))}
          {current?.heading !== null && (
            <g ref={coneRef} className="minimap__cone">
              <path d={conePath} />
            </g>
          )}
          {stops.map((stop) => {
            const here = stop.id === currentId;
            return (
              <g
                key={stop.id}
                className={here ? "minimap__spot is-here" : "minimap__spot"}
                role="button"
                tabIndex={here ? -1 : 0}
                aria-label={here ? `You are in ${stop.name}` : `Go to ${stop.name}`}
                onClick={() => !here && onJump(stop.id)}
                onKeyDown={(e) => {
                  if (!here && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onJump(stop.id);
                  }
                }}
              >
                <circle cx={stop.x} cy={stop.y} r={text * 1.4} className="minimap__hit" />
                <circle cx={stop.x} cy={stop.y} r={text * 0.7} />
              </g>
            );
          })}
        </svg>
      )}
    </aside>
  );
}
