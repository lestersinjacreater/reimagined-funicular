"use client";

import { useRef, useState } from "react";
import { mediaUrl, type MediaItem } from "@/features/content/schema";
import { formatTakenAt } from "@/features/tour/format";
import { mediaAction, readClip, uploadFile, type ClipExtras } from "./api";
import type { Editor } from "./useTourEditor";

const VIDEO = /\.(mp4|mov|m4v|3gp)$/i;
const ACCEPT = /\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|3gp)$/i;

type Job = {
  key: string;
  name: string;
  progress: number;
  state: "waiting" | "uploading" | "processing" | "done" | "failed";
  note?: string;
};

function describe(item: MediaItem): string {
  if (item.kind === "clip") return item.durationS ? `${item.durationS} s clip` : "clip";
  if (item.kind === "photo") return `${item.width}×${item.height}`;
  const how =
    item.sweepSource === "xmp" ? "from the phone" : item.sweepSource === "manual" ? "set by you" : "estimated";
  return `${item.sweepDeg}° (${how})`;
}

/** Upload phone files straight from the phone or a laptop. */
export function MediaPanel({ editor }: { editor: Editor }) {
  const { doc, media, setMedia } = editor;
  const [jobs, setJobs] = useState<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const patch = (key: string, change: Partial<Job>) =>
    setJobs((list) => list.map((j) => (j.key === key ? { ...j, ...change } : j)));

  const uploadAll = async (files: File[]) => {
    const usable = files.filter((f) => ACCEPT.test(f.name) || f.type.startsWith("image/") || f.type.startsWith("video/"));
    const skipped = files.filter((f) => !usable.includes(f));
    if (usable.length === 0) {
      setError(skipped.length ? `Not photos or videos: ${skipped.map((f) => f.name).join(", ")}` : null);
      return;
    }
    setError(skipped.length ? `Skipped (not photos or videos): ${skipped.map((f) => f.name).join(", ")}` : null);
    const queued: Job[] = usable.map((f, i) => ({
      key: `${Date.now()}-${i}-${f.name}`,
      name: f.name,
      progress: 0,
      state: "waiting",
    }));
    setJobs((list) => [...queued, ...list].slice(0, 30));
    setBusy(true);
    // One at a time: kinder to phone connections and the server.
    for (let i = 0; i < usable.length; i++) {
      const file = usable[i];
      const job = queued[i];
      patch(job.key, { state: "uploading" });
      try {
        let extras: ClipExtras = {};
        let note: string | undefined;
        if (VIDEO.test(file.name) || file.type.startsWith("video/")) {
          extras = await readClip(file);
          if (!extras.poster) {
            note = "This browser can't play this clip, so some viewers may not either. On iPhone, film in Most Compatible (H.264).";
          }
        }
        const result = await uploadFile(doc.slug, file, (fraction) => {
          patch(job.key, { progress: fraction, state: fraction >= 0.99 ? "processing" : "uploading" });
        }, extras);
        setMedia(result.media);
        patch(job.key, { state: "done", progress: 1, note: note ?? `Added as ${result.item.kind} “${result.item.id}”.` });
      } catch (e) {
        patch(job.key, { state: "failed", note: e instanceof Error ? e.message : String(e) });
      }
    }
    setBusy(false);
  };

  const remove = async (item: MediaItem) => {
    const used = doc.spots.some(
      (s) =>
        s.pano === item.id ||
        s.hotspots.some((h) =>
          h.kind === "swap" ? h.before === item.id || h.after === item.id : "media" in h && h.media === item.id
        )
    );
    const warning = used ? " It's used in this tour, so that spot or detail will stop showing." : "";
    if (!window.confirm(`Delete ${item.id}?${warning}`)) return;
    try {
      const { media: fresh } = await mediaAction(doc.slug, { action: "remove", id: item.id });
      setMedia(fresh);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div>
      <div
        className={over ? "dropzone is-over" : "dropzone"}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void uploadAll(Array.from(e.dataTransfer.files));
        }}
      >
        <strong>Add photos and videos</strong>
        <span className="muted">
          Panoramas, close-ups, day and evening shots, short clips (under about 20 seconds). Straight from your phone&apos;s
          gallery is fine. Locations are removed before anything is saved.
        </span>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => inputRef.current?.click()}>
          Choose files
        </button>
        <input
          ref={inputRef}
          type="file"
          name="files"
          multiple
          hidden
          accept="image/*,video/*,.heic,.heif"
          onChange={(e) => {
            void uploadAll(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className="notice notice--error">{error}</p>}

      {jobs.length > 0 && (
        <ul className="jobs" data-testid="uploads">
          {jobs.map((j) => (
            <li key={j.key} className={`job job--${j.state}`}>
              <span className="job__name">{j.name}</span>
              <span className="job__state">
                {j.state === "waiting" && "Waiting"}
                {j.state === "uploading" && `Uploading ${Math.round(j.progress * 100)}%`}
                {j.state === "processing" && "Processing…"}
                {j.state === "done" && "Done"}
                {j.state === "failed" && "Failed"}
              </span>
              <span className="job__bar" aria-hidden="true">
                <span style={{ width: `${Math.round(j.progress * 100)}%` }} />
              </span>
              {j.note && <span className="job__note">{j.note}</span>}
            </li>
          ))}
        </ul>
      )}

      {media.items.length === 0 ? (
        <p className="muted">Nothing here yet.</p>
      ) : (
        <ul className="media-grid">
          {media.items.map((item) => (
            <li key={item.id} className="media-item" data-media={item.id}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(item, item.thumb ?? item.src)} alt="" loading="lazy" />
              <div className="media-item__body">
                <span className={`kind kind--${item.kind}`}>{item.kind}</span>
                <strong title={item.original}>{item.id}</strong>
                <span className="muted">{describe(item)}</span>
                <span className="muted">{formatTakenAt(item.takenAt) ?? "No capture time"}</span>
                <button type="button" className="btn btn--small btn--danger" onClick={() => remove(item)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
