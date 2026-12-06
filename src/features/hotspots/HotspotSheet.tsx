"use client";

import { useEffect, useRef, useState } from "react";
import type { ClipHotspot, Hotspot, SwapHotspot } from "@/features/tour/model";
import { formatTakenAt, formatTime } from "@/features/tour/format";
import { SourceTag } from "@/features/facts/SourceTag";

type Props = {
  hotspot: Hotspot;
  stopName: string;
  onClose: () => void;
};

/** When the media was captured, for the line under the title. */
function takenAtOf(hotspot: Hotspot): string | null {
  if (hotspot.kind === "photo" || hotspot.kind === "clip") {
    return formatTakenAt(hotspot.takenAt);
  }
  if (hotspot.kind === "swap") return formatTakenAt(hotspot.afterTakenAt);
  return null;
}

/** Bottom sheet that opens when a buyer taps a hotspot. */
export function HotspotSheet({ hotspot, stopName, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const title = hotspot.kind === "info" ? hotspot.title : hotspot.label;
  const taken = takenAtOf(hotspot);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="sheet__head">
          <div>
            <p className="sheet__room">{stopName}</p>
            <h2 className="sheet__title">{title}</h2>
            <p className="sheet__meta">
              <SourceTag source={hotspot.source} />
              {taken && hotspot.kind !== "swap" && <span>{taken}</span>}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="sheet__close"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </header>

        {hotspot.kind === "photo" && (
          <figure className="sheet__media">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={hotspot.src} alt={hotspot.label} />
            {hotspot.caption && <figcaption>{hotspot.caption}</figcaption>}
          </figure>
        )}

        {hotspot.kind === "swap" && <SwapView hotspot={hotspot} />}

        {hotspot.kind === "clip" && <ClipView hotspot={hotspot} />}

        {hotspot.kind === "info" && (
          <>
            <ul className="sheet__facts">
              {hotspot.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {hotspot.caption && <p className="sheet__note">{hotspot.caption}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** "Daytime" + "2:05 pm" -> "Daytime, 2:05 pm" */
const withTime = (label: string, at: string | null) => {
  const time = at ? formatTime(at) : "";
  return time ? `${label}, ${time}` : label;
};

function SwapView({ hotspot }: { hotspot: SwapHotspot }) {
  const [showAfter, setShowAfter] = useState(false);
  return (
    <figure className="sheet__media">
      <div className="swap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={hotspot.before} alt={hotspot.beforeLabel} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={hotspot.after}
          alt={hotspot.afterLabel}
          className={showAfter ? "swap__after is-on" : "swap__after"}
        />
      </div>
      <button
        type="button"
        className="pill-toggle"
        aria-pressed={showAfter}
        onClick={() => setShowAfter((value) => !value)}
      >
        <span className={!showAfter ? "is-on" : undefined}>
          {withTime(hotspot.beforeLabel, hotspot.beforeTakenAt)}
        </span>
        <span className={showAfter ? "is-on" : undefined}>
          {withTime(hotspot.afterLabel, hotspot.afterTakenAt)}
        </span>
      </button>
      {hotspot.caption && <figcaption>{hotspot.caption}</figcaption>}
    </figure>
  );
}

function ClipView({ hotspot }: { hotspot: ClipHotspot }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  // play() runs inside the tap handler, so phones allow sound.
  const play = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    video.play().then(
      () => setPlaying(true),
      () => setPlaying(false)
    );
  };

  return (
    <figure className="sheet__media">
      <div className="clip">
        <video
          ref={videoRef}
          src={hotspot.src}
          poster={hotspot.poster}
          playsInline
          preload="metadata"
          onEnded={() => setPlaying(false)}
          onPause={() => setPlaying(false)}
        />
        {!playing && (
          <button type="button" className="clip__play" onClick={play}>
            <span aria-hidden="true">&#9654;</span> Play with sound
          </button>
        )}
      </div>
      <figcaption>{hotspot.caption ?? "Filmed on site."}</figcaption>
    </figure>
  );
}
