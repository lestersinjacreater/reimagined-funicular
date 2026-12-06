"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createTour } from "./api";

const toSlug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

/** Starts a tour: a title, and the name used in its link. */
export function NewTourForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSlug = slugTouched ? slug : toSlug(title);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createTour(effectiveSlug, title.trim());
      router.push(`/studio/${effectiveSlug}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <form className="new-tour" onSubmit={submit}>
      <h2>New tour</h2>
      <label className="field">
        <span>Title viewers will see</span>
        <input
          type="text"
          name="title"
          value={title}
          placeholder="2-bed apartment, Kileleshwa"
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={80}
        />
      </label>
      <label className="field">
        <span>Link name (yoursite.com/t/…)</span>
        <input
          type="text"
          name="slug"
          value={effectiveSlug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(toSlug(e.target.value) || e.target.value.toLowerCase());
          }}
          pattern="[a-z0-9][a-z0-9\-]*"
          required
        />
      </label>
      {error && <p className="notice notice--error">{error}</p>}
      <button type="submit" className="btn btn--primary" disabled={busy || !title.trim()}>
        {busy ? "Creating…" : "Create tour"}
      </button>
    </form>
  );
}
