"use client";

import { useState } from "react";
import {
  Hotspot,
  SOURCES,
  SOURCE_LABELS,
  type Hotspot as HotspotType,
  type HotspotKind,
  type MediaItem,
} from "@/features/content/schema";

type Props = {
  value: HotspotType;
  media: MediaItem[];
  onSave: (hotspot: HotspotType) => void;
  onCancel: () => void;
};

const KIND_LABELS: Record<HotspotKind, string> = {
  photo: "Close-up photo",
  swap: "Two photos to swap (e.g. day / evening)",
  clip: "Short video clip",
  info: "Facts list",
};

/** Builds a fresh hotspot of another kind, keeping the shared fields. */
function convert(h: HotspotType, kind: HotspotKind, media: MediaItem[]): HotspotType {
  const base = { id: h.id, label: h.label, yaw: h.yaw, pitch: h.pitch, caption: h.caption };
  const photos = media.filter((m) => m.kind === "photo");
  const clips = media.filter((m) => m.kind === "clip");
  switch (kind) {
    case "photo":
      return { ...base, kind, media: photos[0]?.id ?? "", source: "photographed" };
    case "swap":
      return {
        ...base,
        kind,
        before: photos[0]?.id ?? "",
        after: photos[1]?.id ?? photos[0]?.id ?? "",
        beforeLabel: "Daytime",
        afterLabel: "Evening",
        source: "photographed",
      };
    case "clip":
      return { ...base, kind, media: clips[0]?.id ?? "", source: "photographed" };
    case "info":
      return { ...base, kind, title: h.label || "Details", lines: [], source: "agent" };
  }
}

/** Form for one detail (hotspot) a buyer can tap in a room. */
export function DetailEditor({ value, media, onSave, onCancel }: Props) {
  const [h, setH] = useState<HotspotType>(value);
  const [linesText, setLinesText] = useState(value.kind === "info" ? value.lines.join("\n") : "");
  const [error, setError] = useState<string | null>(null);
  const photos = media.filter((m) => m.kind === "photo");
  const clips = media.filter((m) => m.kind === "clip");

  const set = (patch: Partial<HotspotType>) => setH((prev) => ({ ...prev, ...patch }) as HotspotType);

  const save = () => {
    const candidate =
      h.kind === "info"
        ? { ...h, lines: linesText.split("\n").map((l) => l.trim()).filter(Boolean) }
        : h;
    const cleaned = { ...candidate, caption: candidate.caption?.trim() || undefined };
    const parsed = Hotspot.safeParse(cleaned);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const field = String(issue.path[0] ?? "detail");
      setError(
        field === "media" || field === "before" || field === "after"
          ? "Pick the photo or clip to show."
          : `${field}: ${issue.message}`
      );
      return;
    }
    onSave(parsed.data);
  };

  const mediaSelect = (field: "media" | "before" | "after", items: MediaItem[]) => (
    <select
      name={field}
      value={(h as Record<string, unknown>)[field] as string}
      onChange={(e) => set({ [field]: e.target.value } as Partial<HotspotType>)}
    >
      <option value="">Choose…</option>
      {items.map((m) => (
        <option key={m.id} value={m.id}>
          {m.id}
        </option>
      ))}
    </select>
  );

  return (
    <div className="box" data-testid="detail-editor">
      <h3>Detail at yaw {h.yaw}, pitch {h.pitch}</h3>
      <label className="field">
        <span>Kind</span>
        <select
          name="kind"
          value={h.kind}
          onChange={(e) => setH(convert(h, e.target.value as HotspotKind, media))}
        >
          {(Object.keys(KIND_LABELS) as HotspotKind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Label on the pill (short)</span>
        <input type="text" name="label" value={h.label} maxLength={40} onChange={(e) => set({ label: e.target.value })} />
      </label>

      {h.kind === "photo" && (
        <label className="field">
          <span>Photo</span>
          {mediaSelect("media", photos)}
        </label>
      )}
      {h.kind === "clip" && (
        <label className="field">
          <span>Clip</span>
          {mediaSelect("media", clips)}
        </label>
      )}
      {h.kind === "swap" && (
        <div className="field-row">
          <label className="field">
            <span>First photo</span>
            {mediaSelect("before", photos)}
          </label>
          <label className="field">
            <span>Its label</span>
            <input type="text" name="beforeLabel" value={h.beforeLabel} maxLength={30} onChange={(e) => set({ beforeLabel: e.target.value })} />
          </label>
          <label className="field">
            <span>Second photo</span>
            {mediaSelect("after", photos)}
          </label>
          <label className="field">
            <span>Its label</span>
            <input type="text" name="afterLabel" value={h.afterLabel} maxLength={30} onChange={(e) => set({ afterLabel: e.target.value })} />
          </label>
        </div>
      )}
      {h.kind === "info" && (
        <>
          <label className="field">
            <span>Title</span>
            <input type="text" name="title" value={h.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label className="field">
            <span>Lines (one per line)</span>
            <textarea name="lines" value={linesText} onChange={(e) => setLinesText(e.target.value)} />
          </label>
        </>
      )}

      <label className="field">
        <span>Caption (optional)</span>
        <input type="text" name="caption" value={h.caption ?? ""} maxLength={280} onChange={(e) => set({ caption: e.target.value })} />
      </label>
      <label className="field">
        <span>Where this came from</span>
        <select name="source" value={h.source} onChange={(e) => set({ source: e.target.value as HotspotType["source"] })}>
          {SOURCES.map((s) => (
            <option key={s} value={s}>
              {SOURCE_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      {h.source === "illustrative" && (
        <p className="hint-text">Viewers will see an &quot;Illustrative&quot; tag on this.</p>
      )}
      {error && <p className="notice notice--error">{error}</p>}
      <div className="field-row">
        <button type="button" className="btn btn--primary" onClick={save}>
          Save detail
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
