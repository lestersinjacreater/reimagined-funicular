"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaManifest, TourDoc } from "@/features/content/schema";
import { saveTour } from "./api";

/**
 * The Studio's state: the tour being edited, its media, and saving.
 * Edits go through update(d => { ...change d... }), which works on a
 * copy, so React always sees a new object.
 */
export function useTourEditor(initialDoc: TourDoc, initialMedia: MediaManifest) {
  const [doc, setDoc] = useState(initialDoc);
  const [media, setMedia] = useState(initialMedia);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initialDoc));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(doc) !== savedJson;

  const update = useCallback((change: (draft: TourDoc) => void) => {
    setDoc((previous) => {
      const next = structuredClone(previous);
      change(next);
      return next;
    });
  }, []);

  const docRef = useRef(doc);
  docRef.current = doc;
  const savedJsonRef = useRef(savedJson);
  savedJsonRef.current = savedJson;

  const save = useCallback(async () => {
    const sending = docRef.current;
    setSaving(true);
    setError(null);
    try {
      await saveTour(sending);
      setSavedJson(JSON.stringify(sending));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  /** Applies a change and saves straight away (e.g. Publish). */
  const saveWith = useCallback(
    (change: (draft: TourDoc) => void) => {
      const next = structuredClone(docRef.current);
      change(next);
      docRef.current = next;
      setDoc(next);
      return save();
    },
    [save]
  );

  // Ctrl+S / Cmd+S saves; leaving with unsaved changes asks first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(docRef.current) !== savedJsonRef.current) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [save]);


  return { doc, media, setMedia, update, save, saveWith, dirty, saving, error, setError };
}

export type Editor = ReturnType<typeof useTourEditor>;
