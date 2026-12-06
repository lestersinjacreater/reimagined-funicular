"use client";

import { useState } from "react";
import Link from "next/link";
import type { MediaManifest, TourDoc } from "@/features/content/schema";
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
  { id: "publish", label: "5. Publish" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Props = { initialDoc: TourDoc; initialMedia: MediaManifest };

export function StudioEditor({ initialDoc, initialMedia }: Props) {
  const editor = useTourEditor(initialDoc, initialMedia);
  const { doc, dirty, saving, error, save } = editor;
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
        <a className="btn" href={`/t/${doc.slug}`} target="_blank" rel="noreferrer">
          Preview
        </a>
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
        {tab === "publish" && <PublishPanel editor={editor} />}
      </section>
    </main>
  );
}
