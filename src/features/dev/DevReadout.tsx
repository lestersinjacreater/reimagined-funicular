"use client";

import { useState } from "react";

type Props = {
  stopId: string;
  point: { yaw: number; pitch: number } | null;
};

/**
 * Builder aid, shown with ?dev=1. Tap a doorway or an object in the
 * panorama to get the yaw/pitch to paste into the manifest.
 */
export function DevReadout({ stopId, point }: Props) {
  const [copied, setCopied] = useState(false);
  const snippet = point
    ? `yaw: ${point.yaw}, pitch: ${point.pitch}`
    : null;

  const copy = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="dev" role="status">
      <p className="dev__title">Dev mode &middot; stop: {stopId}</p>
      <p className="dev__value">
        {snippet ?? "Tap the panorama to read angles"}
      </p>
      {snippet && (
        <button type="button" className="dev__copy" onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </button>
      )}
    </div>
  );
}
