"use client";

import { useState } from "react";
import { Num } from "./fields";
import { uniqueId, round2 } from "./ids";
import { PlanCanvas, snapToWall } from "./PlanCanvas";
import type { Editor } from "./useTourEditor";

/** Rooms, doors and north: the measured floor plan. */
export function PlanPanel({ editor }: { editor: Editor }) {
  const { doc, update } = editor;
  const [addingDoor, setAddingDoor] = useState(false);
  const { rooms, doors } = doc.plan;

  const addRoom = () =>
    update((d) => {
      const right = d.plan.rooms.reduce((m, r) => Math.max(m, r.x + r.w), 0);
      d.plan.rooms.push({
        id: uniqueId("room", d.plan.rooms.map((r) => r.id)),
        name: `Room ${d.plan.rooms.length + 1}`,
        x: round2(right),
        y: 0,
        w: 4,
        d: 3,
        ceilingM: 2.7,
      });
    });

  return (
    <div className="split">
      <div>
        <div className="box">
          <h3>Rooms, in metres</h3>
          <p className="hint-text">
            x and y place the room&apos;s top-left corner. Width runs left to right, depth top to bottom.
          </p>
          <div className="row muted" aria-hidden="true" style={{ gridTemplateColumns: "minmax(0,1.4fr) repeat(5, minmax(52px,0.6fr)) 64px", fontSize: 11 }}>
            <span>Name</span><span>x</span><span>y</span><span>Width</span><span>Depth</span><span>Ceiling</span><span />
          </div>
          <ul className="rows">
            {rooms.map((r, i) => (
              <li key={r.id} className="row" style={{ gridTemplateColumns: "minmax(0,1.4fr) repeat(5, minmax(52px,0.6fr)) 64px" }}>
                <input
                  type="text"
                  aria-label="Room name"
                  name={`room-${i}-name`}
                  value={r.name}
                  maxLength={60}
                  onChange={(e) => update((d) => (d.plan.rooms[i].name = e.target.value))}
                />
                <Num hideLabel label={`${r.name} x`} name={`room-${i}-x`} value={r.x} onChange={(v) => update((d) => (d.plan.rooms[i].x = v))} />
                <Num hideLabel label={`${r.name} y`} name={`room-${i}-y`} value={r.y} onChange={(v) => update((d) => (d.plan.rooms[i].y = v))} />
                <Num hideLabel label={`${r.name} width`} name={`room-${i}-w`} value={r.w} min={0.5} onChange={(v) => v > 0 && update((d) => (d.plan.rooms[i].w = v))} />
                <Num hideLabel label={`${r.name} depth`} name={`room-${i}-d`} value={r.d} min={0.5} onChange={(v) => v > 0 && update((d) => (d.plan.rooms[i].d = v))} />
                <Num hideLabel label={`${r.name} ceiling`} name={`room-${i}-c`} value={r.ceilingM ?? 2.7} min={1.8} onChange={(v) => v > 0 && update((d) => (d.plan.rooms[i].ceilingM = v))} />
                <button type="button" className="btn btn--small btn--danger" onClick={() => update((d) => d.plan.rooms.splice(i, 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn" onClick={addRoom}>
            Add room
          </button>
        </div>

        <div className="box">
          <h3>Doors</h3>
          <ul className="rows">
            {doors.map((door, i) => (
              <li key={door.id} className="row row--door">
                <input
                  type="text"
                  aria-label="Door name"
                  value={door.label}
                  maxLength={60}
                  onChange={(e) => update((d) => (d.plan.doors[i].label = e.target.value))}
                />
                <Num hideLabel label={`${door.label} x`} value={door.x} onChange={(v) => update((d) => (d.plan.doors[i].x = v))} />
                <Num hideLabel label={`${door.label} y`} value={door.y} onChange={(v) => update((d) => (d.plan.doors[i].y = v))} />
                <button type="button" className="btn btn--small btn--danger" onClick={() => update((d) => d.plan.doors.splice(i, 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={addingDoor ? "btn is-on" : "btn"} onClick={() => setAddingDoor((v) => !v)} disabled={rooms.length === 0}>
            {addingDoor ? "Click a wall on the plan…" : "Add a door on the plan"}
          </button>
        </div>

        <div className="box">
          <h3>North</h3>
          <Num
            label="Compass direction the top of your plan faces (degrees)"
            name="north"
            value={doc.northDeg}
            step={1}
            min={-360}
            max={360}
            onChange={(v) => update((d) => (d.northDeg = Math.round(v)))}
          />
          <p className="hint-text">
            Find the building on Google Maps (north is up there). If the top of your plan points north-east, enter 45. This tells
            viewers which rooms get morning or afternoon sun.
          </p>
        </div>
      </div>

      <div>
        {addingDoor && <p className="notice">Click on a wall: the door snaps to it.</p>}
        <PlanCanvas
          doc={doc}
          picking={addingDoor}
          onPick={(p) => {
            const at = snapToWall(doc, p, 0.6);
            update((d) =>
              d.plan.doors.push({
                id: uniqueId("door", d.plan.doors.map((x) => x.id)),
                label: `Door ${d.plan.doors.length + 1}`,
                ...at,
              })
            );
            setAddingDoor(false);
          }}
        />
      </div>
    </div>
  );
}
