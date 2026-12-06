"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Hotspot, Tour } from "@/features/tour/model";
import { track } from "@/features/analytics/track";
import { StoryBar } from "@/features/story/StoryBar";
import { HotspotSheet } from "@/features/hotspots/HotspotSheet";
import { WhatsAppButton } from "@/features/leads/WhatsAppButton";
import { FactsPanel } from "@/features/facts/FactsPanel";
import { DevReadout } from "@/features/dev/DevReadout";
import { MiniMap, type MiniMapHandle } from "@/features/map/MiniMap";
import { TourViewer, type TourController } from "./TourViewer";

type OpenHotspot = { stopId: string; hotspot: Hotspot };

/** Where a hotspot was opened from: tapped in the room or the list. */
type OpenedVia = "scene" | "list";

/** How long the "drag to look around" hint stays up, at most. */
const HINT_MS = 6000;

/** The whole tour page: viewer plus the overlays that sell. */
export function TourExperience({ tour }: { tour: Tour }) {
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
  const entered = useRef<{ id: string; at: number } | null>(null);

  const handleStopChange = useCallback(
    (stopId: string) => {
      const now = Date.now();
      const previous = entered.current;
      if (previous?.id === stopId) return;
      if (previous) {
        track(tour.slug, "stop_time", {
          stop: previous.id,
          seconds: Math.round((now - previous.at) / 1000),
        });
      }
      entered.current = { id: stopId, at: now };
      track(tour.slug, "stop_enter", { stop: stopId });
      setCurrentId(stopId);
    },
    [tour.slug]
  );

  useEffect(() => {
    setDevMode(new URLSearchParams(window.location.search).has("dev"));
    track(tour.slug, "tour_open");
    handleStopChange(firstId);
  }, [tour.slug, firstId, handleStopChange]);

  // Time in the last room counts too: send it when the tab is hidden
  // or closed, and start timing afresh if the buyer comes back.
  useEffect(() => {
    const flush = () => {
      const current = entered.current;
      if (!current) return;
      const seconds = Math.round((Date.now() - current.at) / 1000);
      if (seconds > 0) {
        track(tour.slug, "stop_time", { stop: current.id, seconds });
      }
      entered.current = { id: current.id, at: Date.now() };
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
      else if (entered.current) entered.current.at = Date.now();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [tour.slug]);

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
    (stopId: string, hotspotId: string, via: OpenedVia = "scene") => {
      const stop = tour.stops.find((item) => item.id === stopId);
      const hotspot = stop?.hotspots.find((item) => item.id === hotspotId);
      if (!hotspot) return;
      track(tour.slug, "hotspot_open", {
        stop: stopId,
        hotspot: hotspotId,
        kind: hotspot.kind,
        via,
      });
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

  const goTo = (stopId: string, direction: "next" | "prev") => {
    track(tour.slug, "story_step", { to: stopId, direction });
    controllerRef.current?.goTo(stopId);
  };

  const jumpFromMap = (stopId: string) => {
    track(tour.slug, "map_jump", { to: stopId });
    controllerRef.current?.goTo(stopId);
  };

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
    const show = () => handleHotspot(stopId, hotspotId, "list");
    const controller = controllerRef.current;
    if (!controller) {
      show();
      return;
    }
    controller.lookAt(hotspot.yaw, hotspot.pitch).then(show, show);
  };

  return (
    <main className="tour">
      <TourViewer
        tour={tour}
        controllerRef={controllerRef}
        onStopChange={handleStopChange}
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

      <FactsPanel tour={tour} />

      {tour.plan && (
        <MiniMap
          ref={mapRef}
          plan={tour.plan}
          stops={tour.stops}
          currentId={currentId}
          onJump={jumpFromMap}
        />
      )}

      <div className="dock">
        <WhatsAppButton tour={tour} stop={current} />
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
