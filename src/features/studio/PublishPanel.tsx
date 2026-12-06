"use client";

import { canPublish, checkTour } from "./checks";
import type { Editor } from "./useTourEditor";

/** The checklist, the publish switch, and how to put it online. */
export function PublishPanel({ editor }: { editor: Editor }) {
  const { doc, media, update, dirty } = editor;
  const checks = checkTour(doc, media);
  const ready = canPublish(checks);
  const order = { error: 0, warn: 1, ok: 2 } as const;
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);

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
            {doc.published
              ? "Buyers can open it once you save and push."
              : "Only you can see it (in the Studio and while running npm run dev)."}
          </p>
          <div className="field-row">
            <button
              type="button"
              className={doc.published ? "btn" : "btn btn--primary"}
              disabled={!doc.published && !ready}
              onClick={() => update((d) => (d.published = !d.published))}
            >
              {doc.published ? "Unpublish" : "Publish"}
            </button>
            <a className="btn" href={`/t/${doc.slug}`} target="_blank" rel="noreferrer">
              Preview
            </a>
          </div>
          {!ready && !doc.published && <p className="hint-text">Fix the ✕ items to publish.</p>}
          {dirty && <p className="notice">You have unsaved changes: press Save first.</p>}
        </div>
        <div className="box">
          <h3>Put it online</h3>
          <p className="hint-text">Save, then in the terminal:</p>
          <pre className="commands">{`git add content public
git commit -m "Update ${doc.slug} tour"
git push`}</pre>
          <p className="hint-text">
            Your host rebuilds the site on push. The link is /t/{doc.slug}?src=whatsapp (change src to see where viewers come
            from).
          </p>
        </div>
      </div>
    </div>
  );
}
