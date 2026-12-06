import type { MediaManifest, TourDoc } from "@/features/content/schema";

/** Small fetch helpers for the Studio's API routes. */

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${response.status})`);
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

export function uploadFiles(slug: string, files: File[]) {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return call<{ saved: string[]; skipped: string[] }>(`${base(slug)}/upload`, {
    method: "POST",
    body: form,
  });
}

export type ImportSummary = {
  imported?: string[];
  skipped?: number;
  errors?: { original: string; error: string }[];
  note?: string;
};

export const runImport = (
  slug: string,
  opts: { only?: string; sweep?: number; cover?: string } = {}
) =>
  call<{ summary: ImportSummary; media: MediaManifest }>(
    `${base(slug)}/import`,
    json(opts)
  );
