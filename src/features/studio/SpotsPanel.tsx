"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  mediaUrl,
  type Hotspot,
  type Room,
  type Spot,
  type TourDoc,
} from "@/features/content/schema";
import { fitHeading, roomAt, type Pt } from "@/features/geometry/plan";
import { spotHeading } from "@/features/tour/compile";
import { escapeHtml, hotspotHtml } from "@/features/tour/to-nodes";
import { mediaAction } from "./api";
import { DetailEditor } from "./DetailEditor";
import { Num, TextField } from "./fields";
import { uniqueId } from "./ids";
import { PlanCanvas, snapToWall } from "./PlanCanvas";
import { StudioPano, type PanoMarker, type StudioPanoHandle } from "./StudioPano";
import type { Editor } from "./useTourEditor";

type Mode =
  | null
  | { kind: "lm-plan" }
  | { kind: "lm-photo"; at: Pt; label: string }
  | { kind: "hs-place" };

const humanize = (id: string) =>
  id.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());


/** Snaps a plan click to a door, a room corner, or a wall. */
function snapLandmark(doc: TourDoc, p: Pt): { at: Pt; label: string } {
  for (const d of doc.plan.doors) {
    if (Math.hypot(d.x - p.x, d.y - p.y) < 0.35) return { at: { x: d.x, y: d.y }, label: d.label || "Door" };
  }
  for (const r of doc.plan.rooms) {
    const corners = [
      [r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.d], [r.x, r.y + r.d],
    ];
    for (const [x, y] of corners) {
      if (Math.hypot(x - p.x, y - p.y) < 0.35) return { at: { x, y }, label: `${r.name} corner` };
    }
  }
  const at = snapToWall(doc, p, 0.3);
  const onWall = doc.plan.rooms.some(
    (r) =>
      ((Math.abs(at.x - r.x) < 1e-6 || Math.abs(at.x - r.x - r.w) < 1e-6) && at.y >= r.y && at.y <= r.y + r.d) ||
      ((Math.abs(at.y - r.y) < 1e-6 || Math.abs(at.y - r.y - r.d) < 1e-6) && at.x >= r.x && at.x <= r.x + r.w)
  );
  return { at, label: onWall ? "Point on a wall" : "Landmark" };
}

/** The door joining the rooms two spots stand in, if any. */
function doorBetween(doc: TourDoc, a: Pt, b: Pt): string | undefined {
  const ra = roomAt(doc.plan.rooms, a);
  const rb = roomAt(doc.plan.rooms, b);
  if (!ra || !rb || ra.id === rb.id) return undefined;
  const touches = (r: Room, d: Pt) =>
    d.x >= r.x - 0.3 && d.x <= r.x + r.w + 0.3 && d.y >= r.y - 0.3 && d.y <= r.y + r.d + 0.3;
  return doc.plan.doors.find((d) => touches(ra, d) && touches(rb, d))?.id;
}

const QUALITY_TEXT = {
  none: "No landmarks yet",
  single: "1 landmark",
  good: "Accurate",
  check: "Check",
  bad: "Doesn't add up",
} as const;

export function SpotsPanel({ editor }: { editor: Editor }) {
  const { doc, media, update, setMedia } = editor;
  const [selectedId, setSelectedId] = useState<string | null>(doc.spots[0]?.id ?? null);
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState<Hotspot | null>(null);
  const [viewYaw, setViewYaw] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [sweepInput, setSweepInput] = useState<number | null>(null);
  const panoRef = useRef<StudioPanoHandle>(null);
  const lastView = useRef(0);

  const byId = useMemo(() => new Map(media.items.map((m) => [m.id, m])), [media]);
  const spot = doc.spots.find((s) => s.id === selectedId) ?? null;
  const pano = spot ? byId.get(spot.pano) : undefined;
  const fit = spot ? fitHeading(spot, spot.landmarks) : null;
  const headings = useMemo(
    () => Object.fromEntries(doc.spots.map((s) => [s.id, spotHeading(s, byId.get(s.pano), doc.northDeg)])),
    [doc, byId]
  );
  const unused = media.items.filter((m) => m.kind === "pano" && !doc.spots.some((s) => s.pano === m.id));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMode(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const changeSpot = (change: (s: Spot) => void) =>
    update((d) => {
      const s = d.spots.find((x) => x.id === selectedId);
      if (s) change(s);
    });

  const select = (id: string) => {
    setSelectedId(id);
    setMode(null);
    setDraft(null);
    setMessage(null);
    setSweepInput(null);
  };

  const addSpot = (panoId: string) => {
    const taken = doc.spots.map((s) => s.id);
    let id = panoId;
    for (let n = 2; taken.includes(id); n++) id = `${panoId}-${n}`;
    const room =
      doc.plan.rooms.find((r) => !doc.spots.some((s) => roomAt([r], s))) ?? doc.plan.rooms[0];
    const at = room
      ? { x: Math.round((room.x + room.w / 2) * 100) / 100, y: Math.round((room.y + room.d / 2) * 100) / 100 }
      : { x: 1, y: 1 };
    update((d) => {
      d.spots.push({
        id,
        name: room?.name ?? humanize(panoId),
        caption: "",
        pano: panoId,
        ...at,
        cameraM: 1.5,
        startYaw: 0,
        landmarks: [],
        hotspots: [],
      });
      d.story.push(id);
    });
    select(id);
  };

  const removeSpot = () => {
    if (!spot || !window.confirm(`Delete "${spot.name}"? Its landmarks and details go too.`)) return;
    const gone = spot.id;
    update((d) => {
      d.spots = d.spots.filter((s) => s.id !== gone);
      d.connections = d.connections.filter((c) => c.a !== gone && c.b !== gone);
      d.story = d.story.filter((id) => id !== gone);
    });
    setSelectedId(doc.spots.find((s) => s.id !== gone)?.id ?? null);
  };

  const onPlanPick = (p: Pt) => {
    if (mode?.kind !== "lm-plan") return;
    const snapped = snapLandmark(doc, p);
    setMode({ kind: "lm-photo", at: snapped.at, label: snapped.label });
  };

  const onPanoPick = (yaw: number, pitch: number) => {
    if (!spot) return;
    if (mode?.kind === "lm-photo") {
      const { at, label } = mode;
      changeSpot((s) => {
        s.landmarks.push({
          id: uniqueId("lm", s.landmarks.map((l) => l.id)),
          label,
          x: at.x,
          y: at.y,
          yaw,
          pitch,
        });
      });
      setMode(null);
    } else if (mode?.kind === "hs-place") {
      const photo = media.items.find((m) => m.kind === "photo");
      setDraft({
        id: uniqueId("d", spot.hotspots.map((h) => h.id)),
        kind: "photo",
        label: "",
        yaw,
        pitch,
        source: "photographed",
        media: photo?.id ?? "",
      });
      setMode(null);
    }
  };

  const saveDraft = (h: Hotspot) => {
    changeSpot((s) => {
      const i = s.hotspots.findIndex((x) => x.id === h.id);
      if (i >= 0) s.hotspots[i] = h;
      else s.hotspots.push(h);
    });
    setDraft(null);
  };

  /** Re-processes the photo with a new sweep and moves every angle. */
  const applySweep = async (sweep: number) => {
    if (!pano) return;
    const old = pano.sweepDeg ?? 360;
    setBusy("Re-processing the panorama…");
    setMessage(null);
    try {
      const result = await mediaAction(doc.slug, { action: "sweep", id: pano.id, sweep });
      const fresh = result.media.items.find((m) => m.id === pano.id);
      const now = fresh?.sweepDeg ?? sweep;
      const factor = now / old;
      const k = (v: number) => Math.round(v * factor * 10) / 10;
      setMedia(result.media);
      update((d) => {
        for (const s of d.spots) {
          if (s.pano !== pano.id) continue;
          s.startYaw = k(s.startYaw);
          for (const l of s.landmarks) (l.yaw = k(l.yaw)), (l.pitch = k(l.pitch));
          for (const h of s.hotspots) (h.yaw = k(h.yaw)), (h.pitch = k(h.pitch));
        }
      });
      setMessage({ ok: true, text: `Now treated as ${now}°. Landmarks and details moved with it. Save to keep it.` });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  const markers = useMemo<PanoMarker[]>(() => {
    if (!spot) return [];
    const list: PanoMarker[] = [
      ...spot.landmarks.map((l) => ({
        id: `lm:${l.id}`,
        yaw: l.yaw,
        pitch: l.pitch,
        html: '<span class="lm-pin"></span>',
        tooltip: escapeHtml(l.label),
      })),
      ...spot.hotspots.map((h) => ({ id: `hs:${h.id}`, yaw: h.yaw, pitch: h.pitch, html: hotspotHtml(h) })),
    ];
    if (draft && !spot.hotspots.some((h) => h.id === draft.id)) {
      list.push({
        id: `hs:${draft.id}`,
        yaw: draft.yaw,
        pitch: draft.pitch,
        html: hotspotHtml({ kind: draft.kind, label: draft.label || "New detail" }),
      });
    }
    return list;
  }, [spot, draft]);

  if (media.items.every((m) => m.kind !== "pano")) {
    return <p className="notice">Import at least one panorama first (Media tab).</p>;
  }

  const raw =
    pano && fit?.scale && pano.sweepSource !== "xmp"
      ? Math.min(360, Math.max(10, Math.round((pano.sweepDeg ?? 360) * fit.scale)))
      : null;
  // Within a few degrees of a full turn, it almost certainly was one.
  const proposal = raw !== null && raw >= 356 ? 360 : raw;
  // Only suggest a fix that actually changes the sweep.
  const suggested =
    proposal !== null && Math.abs(proposal - (pano?.sweepDeg ?? 360)) >= 2 ? proposal : null;
  const hint =
    mode?.kind === "lm-plan"
      ? "Step 1 of 2: click the landmark on the plan (doors and corners snap)."
      : mode?.kind === "lm-photo"
        ? `Step 2 of 2: click the same ${mode.label.toLowerCase()} in the photo.`
        : mode?.kind === "hs-place"
          ? "Click where the detail is in the photo."
          : null;

  const others = spot ? doc.spots.filter((s) => s.id !== spot.id) : [];
  const connectionWith = (otherId: string) =>
    doc.connections.find(
      (c) => (c.a === spot?.id && c.b === otherId) || (c.b === spot?.id && c.a === otherId)
    );

  return (
    <div className="split split--spot">
      <div>
        {!spot || !pano ? (
          <p className="notice">Add a spot from the list on the right.</p>
        ) : (
          <>
            <div style={{ position: "relative" }}>
              {hint && <p className="pano-mode" role="status">{hint} (Esc cancels)</p>}
              <StudioPano
                key={`${spot.id}:${pano.src}:${pano.updated ?? 0}:${pano.sweepDeg}`}
                ref={panoRef}
                src={mediaUrl(pano, pano.src)}
                panoData={pano.panoData}
                startYaw={spot.startYaw}
                markers={markers}
                picking={mode?.kind === "lm-photo" || mode?.kind === "hs-place"}
                onPick={onPanoPick}
                onView={(yaw) => {
                  const now = performance.now();
                  if (now - lastView.current > 80) {
                    lastView.current = now;
                    setViewYaw(yaw);
                  }
                }}
                onMarker={(id) => {
                  if (!id.startsWith("hs:")) return;
                  const h = spot.hotspots.find((x) => `hs:${x.id}` === id);
                  if (h) setDraft(structuredClone(h));
                }}
              />
            </div>

            <div className="field-row" style={{ margin: "12px 0" }}>
              <button type="button" className={mode?.kind?.startsWith("lm") ? "btn is-on" : "btn"} onClick={() => setMode({ kind: "lm-plan" })}>
                Pin landmark
              </button>
              <button type="button" className={mode?.kind === "hs-place" ? "btn is-on" : "btn"} onClick={() => { setDraft(null); setMode({ kind: "hs-place" }); }}>
                Add detail
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const view = panoRef.current?.getView();
                  if (view) changeSpot((s) => (s.startYaw = view.yaw));
                }}
              >
                Start viewers here
              </button>
            </div>

            <div className="box" data-testid="accuracy">
              <h3>Which way this photo faces</h3>
              <p>
                <span className={`quality quality--${fit?.quality ?? "none"}`}>
                  {QUALITY_TEXT[fit?.quality ?? "none"]}
                </span>{" "}
                {fit?.heading !== null && fit?.heading !== undefined && (
                  <span className="muted">
                    faces {Math.round(fit.heading)}° on the plan
                    {fit.spread !== null && `, landmarks agree within ${Math.round(fit.spread * 10) / 10}°`}
                  </span>
                )}
              </p>
              {fit?.quality === "none" && (
                <p className="hint-text">Pin two things you can see from here: doors, window edges, room corners.</p>
              )}
              {fit?.quality === "single" && <p className="hint-text">Pin one more landmark to check accuracy.</p>}
              {suggested !== null && (
                <p>
                  The angles look stretched: this photo probably covers about {suggested}°, not{" "}
                  {pano.sweepDeg}°.{" "}
                  <button type="button" className="btn btn--small btn--primary" disabled={!!busy} onClick={() => applySweep(suggested)}>
                    Fix sweep to {suggested}°
                  </button>
                </p>
              )}
              <p className="muted" style={{ fontSize: 12 }}>
                Sweep: {pano.sweepDeg}° (
                {pano.sweepSource === "xmp" ? "from the phone" : pano.sweepSource === "manual" ? "set by you" : "estimated"})
              </p>
              {pano.sweepSource !== "xmp" && (
                <div className="field-row">
                  {pano.sweepDeg !== 360 && (
                    <button type="button" className="btn btn--small" disabled={!!busy} onClick={() => applySweep(360)}>
                      It was a full turn (360°)
                    </button>
                  )}
                  <Num label="Sweep in degrees" hideLabel value={sweepInput ?? pano.sweepDeg ?? 360} step={1} min={10} max={360} onChange={setSweepInput} />
                  <button type="button" className="btn btn--small" disabled={!!busy || !sweepInput} onClick={() => sweepInput && applySweep(sweepInput)}>
                    Set sweep
                  </button>
                </div>
              )}
              {busy && <p className="muted">{busy}</p>}
              {message && <p className={message.ok ? "notice notice--ok" : "notice notice--error"}>{message.text}</p>}
              {spot.landmarks.length > 0 && (
                <ul className="rows" style={{ marginTop: 10 }}>
                  {spot.landmarks.map((l, i) => (
                    <li key={l.id} className="item">
                      <span>
                        <input
                          type="text"
                          aria-label="Landmark name"
                          value={l.label}
                          maxLength={60}
                          onChange={(e) => changeSpot((s) => (s.landmarks[i].label = e.target.value))}
                        />
                      </span>
                      <span className="muted">yaw {l.yaw}</span>
                      <button type="button" className="btn btn--small btn--danger" onClick={() => changeSpot((s) => s.landmarks.splice(i, 1))}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="box">
              <h3>Details viewers can tap</h3>
              {spot.hotspots.length === 0 && !draft && <p className="hint-text">None yet. Use “Add detail”.</p>}
              <ul className="rows">
                {spot.hotspots.map((h, i) => (
                  <li key={h.id} className={draft?.id === h.id ? "item is-selected" : "item"}>
                    <span>
                      <strong>{h.label}</strong> <span className="muted">· {h.kind}</span>
                    </span>
                    <button type="button" className="btn btn--small" onClick={() => setDraft(structuredClone(h))}>
                      Edit
                    </button>
                    <button type="button" className="btn btn--small btn--danger" onClick={() => changeSpot((s) => s.hotspots.splice(i, 1))}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {draft && (
                <DetailEditor key={draft.id} value={draft} media={media.items} onSave={saveDraft} onCancel={() => setDraft(null)} />
              )}
            </div>
          </>
        )}
      </div>

      <div>
        <div className="box">
          <h3>Spots</h3>
          <ul className="rows">
            {doc.spots.map((s) => {
              const q = fitHeading(s, s.landmarks).quality;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    className={s.id === selectedId ? "item is-selected" : "item"}
                    style={{ width: "100%", cursor: "pointer", color: "inherit" }}
                    onClick={() => select(s.id)}
                  >
                    <span style={{ textAlign: "left" }}>{s.name}</span>
                    <span className={`quality quality--${q}`}>{QUALITY_TEXT[q]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {unused.length > 0 && (
            <label className="field">
              <span>Add a spot from a panorama</span>
              <select name="add-spot" value="" onChange={(e) => e.target.value && addSpot(e.target.value)}>
                <option value="">Choose a panorama…</option>
                {unused.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {mode?.kind === "lm-plan" && <p className="notice">{hint}</p>}
        <PlanCanvas
          doc={doc}
          headings={headings}
          selectedSpotId={selectedId}
          viewYaw={viewYaw}
          picking={mode?.kind === "lm-plan"}
          pending={mode?.kind === "lm-photo" ? mode.at : null}
          onPick={onPlanPick}
          onSelectSpot={select}
        />

        {spot && (
          <div className="box" style={{ marginTop: 14 }}>
            <h3>This spot</h3>
            <TextField label="Name" name="spot-name" value={spot.name} maxLength={60} onChange={(v) => changeSpot((s) => (s.name = v))} />
            <TextField label="Caption viewers read" name="spot-caption" value={spot.caption} maxLength={280} multiline onChange={(v) => changeSpot((s) => (s.caption = v))} />
            <div className="field-row">
              <Num label="x (m)" name="spot-x" value={spot.x} onChange={(v) => changeSpot((s) => (s.x = v))} />
              <Num label="y (m)" name="spot-y" value={spot.y} onChange={(v) => changeSpot((s) => (s.y = v))} />
              <Num label="Phone height (m)" name="spot-camera" value={spot.cameraM} min={0.3} max={3} onChange={(v) => changeSpot((s) => (s.cameraM = v))} />
            </div>
            <p className="hint-text">x and y are metres from the top-left of the plan, where you stood.</p>

            {others.length > 0 && (
              <>
                <h3>Viewers can walk to</h3>
                <ul className="rows">
                  {others.map((o) => {
                    const c = connectionWith(o.id);
                    return (
                      <li key={o.id} className="item">
                        <span>
                          <label>
                            <input
                              type="checkbox"
                              name={`walk-${o.id}`}
                              checked={!!c}
                              onChange={() =>
                                update((d) => {
                                  if (c) {
                                    d.connections = d.connections.filter((y) => !(y.a === c.a && y.b === c.b));
                                  } else {
                                    d.connections.push({ a: spot.id, b: o.id, via: doorBetween(d, spot, o) });
                                  }
                                })
                              }
                            />{" "}
                            {o.name}
                          </label>
                        </span>
                        {c && (
                          <select
                            aria-label={`Route to ${o.name}`}
                            value={c.via ?? ""}
                            onChange={(e) =>
                              update((d) => {
                                const x = d.connections.find((y) => y.a === c.a && y.b === c.b);
                                if (x) x.via = e.target.value || undefined;
                              })
                            }
                          >
                            <option value="">Straight there</option>
                            {doc.plan.doors.map((door) => (
                              <option key={door.id} value={door.id}>
                                Through {door.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            <button type="button" className="btn btn--danger btn--small" onClick={removeSpot}>
              Delete this spot
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
