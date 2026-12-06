"use client";

import { useRef, useState } from "react";
import { mediaUrl, type MediaItem } from "@/features/content/schema";
import { formatTakenAt } from "@/features/tour/format";
import { runImport, uploadFiles } from "./api";
import type { Editor } from "./useTourEditor";

function describe(item: MediaItem): string {
  if (item.kind === "clip") return `${item.durationS ?? "?"} s clip`;
  if (item.kind === "photo") return `${item.width}×${item.height}`;
  const how =
    item.sweepSource === "xmp" ? "from the phone" : item.sweepSource === "manual" ? "set by you" : "estimated";
  return `${item.sweepDeg}° (${how})`;
}

/** Upload phone files, import them, and see what came out. */
export function MediaPanel({ editor }: { editor: Editor }) {
  const { doc, media, setMedia } = editor;
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const importNow = async (prefix = "") => {
    setBusy(true);
    setStatus({ ok: true, text: `${prefix}Importing…` });
    try {
      const { summary, media: fresh } = await runImport(doc.slug);
      setMedia(fresh);
      const n = summary.imported?.length ?? 0;
      const problems = summary.errors?.length ?? 0;
      setStatus({
        ok: problems === 0,
        text:
          summary.note ??
          `${prefix}Imported ${n} new ${n === 1 ? "file" : "files"}` +
            (summary.skipped ? `, ${summary.skipped} unchanged` : "") +
            (problems ? `, ${problems} with problems (listed below)` : "") +
            ".",
      });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const upload = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    setStatus({ ok: true, text: `Uploading ${files.length} ${files.length === 1 ? "file" : "files"}…` });
    try {
      const { saved, skipped } = await uploadFiles(doc.slug, files);
      const note = skipped.length ? ` Skipped (not photos or videos): ${skipped.join(", ")}.` : "";
      await importNow(`Uploaded ${saved.length}.${note} `);
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : String(e) });
      setBusy(false);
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
          void upload(Array.from(e.dataTransfer.files));
        }}
      >
        <strong>Drop phone photos and videos here</strong>
        <span className="muted">Panoramas, close-ups, day and evening shots, short clips. HEIC is fine.</span>
        <div className="field-row">
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => inputRef.current?.click()}>
            Choose files
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => importNow()}>
            Import from raw/{doc.slug}/
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          name="files"
          multiple
          hidden
          accept="image/*,video/*,.heic,.heif"
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {status && (
        <p className={status.ok ? "notice notice--ok" : "notice notice--error"} role="status" data-testid="import-status">
          {status.text}
        </p>
      )}
      {media.errors.length > 0 && (
        <ul className="checks">
          {media.errors.map((e) => (
            <li key={e.original} className="error">
              {e.original}: {e.error}
            </li>
          ))}
        </ul>
      )}

      {media.items.length === 0 ? (
        <p className="muted">Nothing imported yet.</p>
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
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
