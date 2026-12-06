"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Hotspot, Tour } from "@/features/tour/model";
import { StoryBar } from "@/features/story/StoryBar";
import { HotspotSheet } from "@/features/hotspots/HotspotSheet";
import { DevReadout } from "@/features/dev/DevReadout";
import { MiniMap, type MiniMapHandle } from "@/features/map/MiniMap";
import { TourViewer, type TourController } from "./TourViewer";

type OpenHotspot = { stopId: string; hotspot: Hotspot };

/** How long the "drag to look around" hint stays up, at most. */
const HINT_MS = 6000;

/** The whole tour page: the viewer, the map and the story bar. */
export type TourMode = "page" | "embed" | "preview";

type Props = {
  tour: Tour;
  /** page: its own page. embed: in an <iframe>. preview: in the Studio. */
  mode?: TourMode;
};

export function TourExperience({ tour, mode = "page" }: Props) {
  const controllerRef = useRef<TourController | null>(null);
  const mapRef = useRef<MiniMapHandle>(null);
  const firstId = tour.story[0] ?? tour.stops[0]?.id ?? "";
  const [currentId, setCurrentId] = useState(firstId);
  const [open, setOpen] = useState<OpenHotspot | null>(null);
  const [hint, setHint] = useState(true);
  const [devMode, setDevMode] = useState(false);
  const [devPoint, setDevPoint] = useState<{
    yaw: number;
    pitch: number;
  } | null>(null);

  useEffect(() => {
    setDevMode(new URLSearchParams(window.location.search).has("dev"));
  }, []);

  // First-time 360 users often don't know they can turn around.
  // The hint goes on their first touch, click or key, or by itself.
  useEffect(() => {
    if (!hint) return;
    const hide = () => setHint(false);
    const timer = window.setTimeout(hide, HINT_MS);
    window.addEventListener("pointerdown", hide, { capture: true });
    window.addEventListener("keydown", hide, { capture: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", hide, { capture: true });
      window.removeEventListener("keydown", hide, { capture: true });
    };
  }, [hint]);

  const handleHotspot = useCallback(
    (stopId: string, hotspotId: string) => {
      const stop = tour.stops.find((item) => item.id === stopId);
      const hotspot = stop?.hotspots.find((item) => item.id === hotspotId);
      if (!hotspot) return;
      setOpen({ stopId, hotspot });
    },
    [tour]
  );

  const handleViewerClick = useCallback(
    (yaw: number, pitch: number) => {
      if (devMode) setDevPoint({ yaw, pitch });
    },
    [devMode]
  );

  const goTo = (stopId: string) => controllerRef.current?.goTo(stopId);

  const handleView = useCallback((yaw: number) => {
    mapRef.current?.setYaw(yaw);
  }, []);

  const closeSheet = useCallback(() => setOpen(null), []);

  const current =
    tour.stops.find((stop) => stop.id === currentId) ?? tour.stops[0];
  const openStopName =
    tour.stops.find((stop) => stop.id === open?.stopId)?.name ?? "";

  if (!current) {
    return <p className="empty">This tour has no rooms yet.</p>;
  }

  // From the list: turn to face the thing first, then open it,
  // so the buyer learns where it is in the room.
  const openFromList = (hotspotId: string) => {
    const hotspot = current.hotspots.find((item) => item.id === hotspotId);
    if (!hotspot) return;
    const stopId = current.id;
    const show = () => handleHotspot(stopId, hotspotId);
    const controller = controllerRef.current;
    if (!controller) {
      show();
      return;
    }
    controller.lookAt(hotspot.yaw, hotspot.pitch).then(show, show);
  };

  return (
    <main className={mode === "preview" ? "tour tour--inline" : "tour"}>
      <TourViewer
        tour={tour}
        controllerRef={controllerRef}
        onStopChange={setCurrentId}
        onHotspot={handleHotspot}
        onViewerClick={handleViewerClick}
        onView={handleView}
      />

      {hint && (
        <p className="hint" aria-hidden="true">
          <span className="hint__icon">&#8596;</span>
          Drag to look around
        </p>
      )}

      {tour.plan && (
        <MiniMap
          ref={mapRef}
          plan={tour.plan}
          stops={tour.stops}
          currentId={currentId}
          onJump={goTo}
        />
      )}

      <div className="dock">
        <StoryBar
          tour={tour}
          current={current}
          onGo={goTo}
          onSpot={openFromList}
        />
      </div>

      {open && (
        <HotspotSheet
          hotspot={open.hotspot}
          stopName={openStopName}
          onClose={closeSheet}
        />
      )}

      {devMode && <DevReadout stopId={currentId} point={devPoint} />}
    </main>
  );
}
