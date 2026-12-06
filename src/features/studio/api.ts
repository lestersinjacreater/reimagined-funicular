import type { MediaItem, MediaManifest, TourDoc } from "@/features/content/schema";

/** Small fetch helpers for the Studio's API routes. */

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = (data as { error?: string }).error;
    if (response.status === 401) throw new Error(message ?? "Please sign in again.");
    throw new Error(message ?? `Request failed (${response.status})`);
  }
  return data as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

const base = (slug: string) => `/api/studio/tours/${slug}`;

export const createTour = (slug: string, title: string) =>
  call<{ doc: TourDoc }>("/api/studio/tours", json({ slug, title }));

export const saveTour = (doc: TourDoc) =>
  call<{ doc: TourDoc }>(base(doc.slug), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ doc }),
  });

export type ClipExtras = { poster?: string; durationS?: number; width?: number; height?: number };

/**
 * Sends one file in chunks (the server takes at most ~4 MB per
 * request), then asks it to process the file.
 */
export async function uploadFile(
  slug: string,
  file: File,
  onProgress: (fraction: number) => void,
  extras: ClipExtras = {}
) {
  const start = await call<{ id: string; chunkSize: number; chunks: number }>(
    `${base(slug)}/uploads`,
    json({ name: file.name, type: file.type, size: file.size })
  );
  for (let i = 0; i < start.chunks; i++) {
    const part = file.slice(i * start.chunkSize, (i + 1) * start.chunkSize);
    const send = () =>
      call(`/api/studio/uploads/${start.id}/${i}`, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: part,
      });
    // One retry: phone connections drop now and then.
    await send().catch(() => send());
    onProgress((i + 1) / (start.chunks + 1));
  }
  const result = await call<{ item: MediaItem; media: MediaManifest }>(
    `/api/studio/uploads/${start.id}/complete`,
    json(extras)
  );
  onProgress(1);
  return result;
}

export type MediaAction =
  | { action: "sweep"; id: string; sweep: number }
  | { action: "cover"; id: string }
  | { action: "remove"; id: string };

export const mediaAction = (slug: string, body: MediaAction) =>
  call<{ media: MediaManifest }>(`${base(slug)}/media`, json(body));

/**
 * Grabs a frame, the length and the size of a clip in the browser
 * (servers on Vercel can't run video tools). Empty if this browser
 * can't play the clip.
 */
export function readClip(file: File): Promise<ClipExtras> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const done = (extras: ClipExtras) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(extras);
    };
    const timer = window.setTimeout(() => done({}), 10_000);
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
    };
    video.onseeked = () => {
      window.clearTimeout(timer);
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      done({
        poster: canvas.toDataURL("image/jpeg", 0.85),
        durationS: Number.isFinite(video.duration) ? video.duration : undefined,
        width: video.videoWidth,
        height: video.videoHeight,
      });
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done({});
    };
    video.src = url;
  });
}
