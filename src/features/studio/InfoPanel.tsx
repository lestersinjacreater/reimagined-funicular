"use client";

import { useState } from "react";
import { SOURCES, SOURCE_LABELS, type Source } from "@/features/content/schema";
import { isPlaceholderPhone } from "@/features/tour/format";
import { mediaAction } from "./api";
import { TextField } from "./fields";
import type { Editor } from "./useTourEditor";

/** Title, price, agent, facts, the guided story, and the cover. */
export function InfoPanel({ editor }: { editor: Editor }) {
  const { doc, media, update, setMedia } = editor;
  const [coverFrom, setCoverFrom] = useState(media.cover?.from ?? "");
  const [coverVersion, setCoverVersion] = useState(0);
  const [coverMsg, setCoverMsg] = useState<string | null>(null);
  const images = media.items.filter((m) => m.kind !== "clip");
  const spotName = new Map(doc.spots.map((s) => [s.id, s.name]));
  const notInStory = doc.spots.filter((s) => !doc.story.includes(s.id));

  const makeCover = async () => {
    setCoverMsg("Making the cover…");
    try {
      const { media: fresh } = await mediaAction(doc.slug, { action: "cover", id: coverFrom });
      setMedia(fresh);
      setCoverVersion(Date.now());
      setCoverMsg(null);
    } catch (e) {
      setCoverMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const moveStory = (i: number, by: number) =>
    update((d) => {
      const j = i + by;
      if (j < 0 || j >= d.story.length) return;
      [d.story[i], d.story[j]] = [d.story[j], d.story[i]];
    });

  return (
    <div className="split">
      <div>
        <div className="box">
          <h3>The property</h3>
          <TextField label="Title" name="title" value={doc.title} maxLength={80} onChange={(v) => update((d) => (d.title = v))} />
          <TextField label="Area" name="area" value={doc.area} maxLength={80} placeholder="Kilimani, Nairobi" onChange={(v) => update((d) => (d.area = v))} />
          <TextField label="Short summary (link previews)" name="summary" value={doc.summary} maxLength={300} multiline onChange={(v) => update((d) => (d.summary = v))} />
        </div>

        <div className="box">
          <h3>Listing extras (optional)</h3>
          <p className="hint-text">Leave these empty for agents&apos; websites: the tour then shows no price and no WhatsApp button.</p>
          <label className="field">
            <span>Price in KES</span>
            <input
              type="text"
              inputMode="numeric"
              name="price"
              value={doc.priceKes === null ? "" : String(doc.priceKes)}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^\d]/g, "");
                update((d) => (d.priceKes = digits ? Number(digits) : null));
              }}
            />
          </label>
          <TextField label="Agent's name" name="agent" value={doc.agentName} maxLength={60} onChange={(v) => update((d) => (d.agentName = v))} />
          <TextField
            label="Agent's WhatsApp number (international, no +)"
            name="whatsapp"
            type="tel"
            value={doc.whatsapp}
            maxLength={20}
            placeholder="2547XXXXXXXX"
            onChange={(v) => update((d) => (d.whatsapp = v.replace(/[^\d]/g, "")))}
          />
          {doc.whatsapp && isPlaceholderPhone(doc.whatsapp) && (
            <p className="hint-text">That doesn&apos;t look like a full number yet (9 to 15 digits).</p>
          )}
        </div>

        <div className="box">
          <h3>Key facts</h3>
          <ul className="rows">
            {doc.facts.map((f, i) => (
              <li key={i} className="row row--fact">
                <input type="text" aria-label="Fact" placeholder="Service charge" value={f.label} maxLength={40} onChange={(e) => update((d) => (d.facts[i].label = e.target.value))} />
                <input type="text" aria-label="Value" placeholder="KES 6,000 / month" value={f.value} maxLength={80} onChange={(e) => update((d) => (d.facts[i].value = e.target.value))} />
                <select aria-label="Source" value={f.source} onChange={(e) => update((d) => (d.facts[i].source = e.target.value as Source))}>
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {SOURCE_LABELS[s]}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn btn--small btn--danger" onClick={() => update((d) => d.facts.splice(i, 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn"
            onClick={() => update((d) => d.facts.push({ label: "", value: "", source: "agent" }))}
          >
            Add fact
          </button>
          <p className="hint-text" style={{ marginTop: 10 }}>
            Say where each fact came from. &quot;Measured&quot; means you measured it yourself.
          </p>
        </div>
      </div>

      <div>
        <div className="box">
          <h3>Guided story order</h3>
          <ul className="rows">
            {doc.story.map((id, i) => (
              <li key={id} className="item">
                <span>
                  {i + 1}. {spotName.get(id) ?? id}
                </span>
                <button type="button" className="btn btn--small" aria-label="Move up" onClick={() => moveStory(i, -1)} disabled={i === 0}>
                  ↑
                </button>
                <button type="button" className="btn btn--small" aria-label="Move down" onClick={() => moveStory(i, 1)} disabled={i === doc.story.length - 1}>
                  ↓
                </button>
                <button type="button" className="btn btn--small btn--danger" onClick={() => update((d) => d.story.splice(i, 1))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          {notInStory.map((s) => (
            <button key={s.id} type="button" className="btn btn--small" style={{ marginRight: 6 }} onClick={() => update((d) => d.story.push(s.id))}>
              + {s.name}
            </button>
          ))}
        </div>

        <div className="box">
          <h3>Cover for link previews</h3>
          {media.cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`${media.cover.src}?v=${coverVersion}`}
              alt="Current cover"
              style={{ width: "100%", borderRadius: 10, marginBottom: 10 }}
            />
          )}
          <div className="field-row">
            <select aria-label="Cover image" value={coverFrom} onChange={(e) => setCoverFrom(e.target.value)}>
              <option value="">Choose a photo…</option>
              {images.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
            <button type="button" className="btn" disabled={!coverFrom} onClick={makeCover}>
              Make cover
            </button>
          </div>
          {coverMsg && <p className="muted">{coverMsg}</p>}
        </div>
      </div>
    </div>
  );
}
