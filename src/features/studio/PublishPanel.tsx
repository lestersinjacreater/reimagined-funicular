"use client";

import { useEffect, useState } from "react";
import { canPublish, checkTour } from "./checks";
import type { Editor } from "./useTourEditor";

/** The checklist, publishing, and the link and embed code for agents. */
// siteUrl: the site's public address from the server (see
// features/site.ts). Empty means use the browser's address.
export function PublishPanel({ editor, siteUrl = "" }: { editor: Editor; siteUrl?: string }) {
  const { doc, media, saveWith, saving } = editor;
  const checks = checkTour(doc, media);
  const ready = canPublish(checks);
  const order = { error: 0, warn: 1, ok: 2 } as const;
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => setOrigin(siteUrl || window.location.origin), [siteUrl]);

  const page = `${origin}/t/${doc.slug}`;
  const embed = `${origin}/embed/${doc.slug}`;
  const title = doc.title.replace(/"/g, "&quot;");
  const code =
    `<iframe src="${embed}" title="${title}" width="100%" height="560" ` +
    `style="border:0;border-radius:12px" allow="fullscreen" loading="lazy"></iframe>`;

  const copy = async (what: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="split">
      <div>
        <h3>Checklist</h3>
        <ul className="checks" data-testid="checks">
          {sorted.map((c, i) => (
            <li key={i} className={c.level}>
              {c.text}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="box">
          <h3>Status</h3>
          <p>
            <span className={doc.published ? "badge badge--live" : "badge badge--draft"}>
              {doc.published ? "Published" : "Draft"}
            </span>{" "}
            {doc.published ? "Anyone with the link can view it." : "Only you can see it, in the Preview tab."}
          </p>
          <button
            type="button"
            className={doc.published ? "btn" : "btn btn--primary"}
            disabled={saving || (!doc.published && !ready)}
            onClick={() => saveWith((d) => (d.published = !d.published))}
          >
            {doc.published ? "Unpublish" : "Publish"}
          </button>
          {!ready && !doc.published && <p className="hint-text">Fix the ✕ items to publish.</p>}
        </div>

        <div className="box">
          <h3>For agents&apos; websites</h3>
          <p className="hint-text">
            Paste this where the tour should appear on the agent&apos;s page (in WordPress, use a &quot;Custom HTML&quot;
            block). {doc.published ? "" : "It works once the tour is published."}
          </p>
          <textarea className="embed-code" readOnly value={code} aria-label="Embed code" rows={4} />
          <div className="field-row">
            <button type="button" className="btn" onClick={() => copy("code", code)}>
              {copied === "code" ? "Copied" : "Copy embed code"}
            </button>
            <button type="button" className="btn" onClick={() => copy("link", page)}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
          </div>
          {doc.published && (
            <p className="hint-text" style={{ marginTop: 10 }}>
              <a href={page} target="_blank" rel="noreferrer">
                Open the tour page
              </a>{" "}
              ·{" "}
              <a href={embed} target="_blank" rel="noreferrer">
                Open the embed
              </a>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
