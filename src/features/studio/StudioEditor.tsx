"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { MediaManifest, TourDoc } from "@/features/content/schema";
import { compileTour } from "@/features/tour/compile";
import { TourExperience } from "@/features/tour/TourExperience";
import { InfoPanel } from "./InfoPanel";
import { MediaPanel } from "./MediaPanel";
import { PlanPanel } from "./PlanPanel";
import { PublishPanel } from "./PublishPanel";
import { SpotsPanel } from "./SpotsPanel";
import { useTourEditor } from "./useTourEditor";

const TABS = [
  { id: "media", label: "1. Media" },
  { id: "plan", label: "2. Floor plan" },
  { id: "spots", label: "3. Spots" },
  { id: "info", label: "4. Tour info" },
  { id: "preview", label: "5. Preview" },
  { id: "publish", label: "6. Publish" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Props = { initialDoc: TourDoc; initialMedia: MediaManifest; siteUrl?: string };

export function StudioEditor({ initialDoc, initialMedia, siteUrl }: Props) {
  const editor = useTourEditor(initialDoc, initialMedia);
  const { doc, media, dirty, saving, error, save } = editor;
  // The preview shows unsaved edits too: what viewers will see.
  const preview = useMemo(() => compileTour(doc, media), [doc, media]);
  const [tab, setTab] = useState<Tab>(() =>
    initialMedia.items.length === 0 ? "media" : initialDoc.plan.rooms.length === 0 ? "plan" : "spots"
  );

  return (
    <main className="studio__page">
      <div className="editor__head">
        <h1>{doc.title || doc.slug}</h1>
        <span className={dirty ? "save-state is-dirty" : "save-state"} data-testid="save-state">
          {saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
        </span>
        <button type="button" className="btn btn--primary" onClick={() => save()} disabled={saving || !dirty}>
          Save
        </button>
        <button type="button" className="btn" onClick={() => setTab("preview")}>
          Preview
        </button>
        <Link className="btn" href="/studio/stats">
          Numbers
        </Link>
      </div>
      {error && <p className="notice notice--error">{error}</p>}

      <ul className="tabs" role="tablist">
        {TABS.map((t) => (
          <li key={t.id}>
            <button type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          </li>
        ))}
      </ul>

      <section className="panel" role="tabpanel">
        {tab === "media" && <MediaPanel editor={editor} />}
        {tab === "plan" && <PlanPanel editor={editor} />}
        {tab === "spots" && <SpotsPanel editor={editor} />}
        {tab === "info" && <InfoPanel editor={editor} />}
        {tab === "preview" &&
          (preview.stops.length === 0 ? (
            <p className="notice">Add a spot (a panorama) to see the tour.</p>
          ) : (
            <div className="preview-frame" data-testid="preview">
              <TourExperience tour={preview} mode="preview" />
            </div>
          ))}
        {tab === "publish" && <PublishPanel editor={editor} siteUrl={siteUrl} />}
      </section>
    </main>
  );
}
