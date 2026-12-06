"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Tour } from "@/features/tour/model";
import { arrivalYaw } from "@/features/geometry/plan";
import { parseMarkerId, toNodes } from "./to-nodes";

export type TourController = {
  goTo: (stopId: string) => void;
  /** Turns the view to face a spot (degrees), resolves when done. */
  lookAt: (yaw: number, pitch: number) => Promise<void>;
};

type Props = {
  tour: Tour;
  controllerRef: RefObject<TourController | null>;
  onStopChange: (stopId: string) => void;
  onHotspot: (stopId: string, hotspotId: string) => void;
  onViewerClick?: (yaw: number, pitch: number) => void;
  /** Called as the buyer looks around (yaw in degrees). */
  onView?: (yaw: number) => void;
};

const toDegrees = (radians: number) =>
  Math.round((radians * 180) / Math.PI);

/** The viewer's API works in radians; the tour uses degrees. */
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const signedYaw = (radians: number) => {
  const degrees = toDegrees(radians) % 360;
  return degrees > 180 ? degrees - 360 : degrees;
};

const FADE = { showLoader: true, speed: 700, effect: "fade", rotation: false } as const;

export function TourViewer({
  tour,
  controllerRef,
  onStopChange,
  onHotspot,
  onViewerClick,
  onView,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onStopChange, onHotspot, onViewerClick, onView });
  callbacks.current = { onStopChange, onHotspot, onViewerClick, onView };

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;

    async function start() {
      const [core, markersModule, tourModule, rangeModule] = await Promise.all([
        import("@photo-sphere-viewer/core"),
        import("@photo-sphere-viewer/markers-plugin"),
        import("@photo-sphere-viewer/virtual-tour-plugin"),
        import("@photo-sphere-viewer/visible-range-plugin"),
      ]);
      if (cancelled || !containerRef.current) return;

      const { Viewer } = core;
      const { MarkersPlugin } = markersModule;
      const { VirtualTourPlugin } = tourModule;
      const { VisibleRangePlugin } = rangeModule;

      const firstId = tour.story[0] ?? tour.stops[0]?.id;
      const first = tour.stops.find((stop) => stop.id === firstId);
      if (!first) return;
      const stopById = new Map(tour.stops.map((s) => [s.id, s]));

      const viewer = new Viewer({
        container: containerRef.current,
        navbar: false,
        loadingTxt: "Loading room...",
        defaultYaw: `${first.startYaw}deg`,
        defaultPitch: 0,
        defaultZoomLvl: 0,
        minFov: 30,
        maxFov: 64,
        canvasBackground: "#07080d",
        mousewheelCtrlKey: false,
        plugins: [
          MarkersPlugin,
          VisibleRangePlugin.withConfig({ usePanoData: true }),
          VirtualTourPlugin.withConfig({
            positionMode: "manual",
            renderMode: "2d",
            startNodeId: first.id,
            nodes: toNodes(tour),
            // Walking through a door keeps you facing the same way in
            // the real house, worked out from each photo's heading.
            transitionOptions: (toNode, fromNode, fromLink) => {
              const from = fromNode ? stopById.get(fromNode.id) : undefined;
              const to = stopById.get(toNode.id);
              const link = from?.links.find((l) => l.to === toNode.id);
              if (
                !fromLink ||
                !link ||
                from?.heading == null ||
                to?.heading == null
              ) {
                return FADE;
              }
              const arrive = arrivalYaw(from.heading, link.yaw, to.heading);
              return { ...FADE, rotateTo: { yaw: toRadians(arrive), pitch: 0 } };
            },
          }),
        ],
      });

      const markers = viewer.getPlugin<InstanceType<typeof MarkersPlugin>>(
        MarkersPlugin
      );
      const virtualTour = viewer.getPlugin<
        InstanceType<typeof VirtualTourPlugin>
      >(VirtualTourPlugin);
      const range = viewer.getPlugin<InstanceType<typeof VisibleRangePlugin>>(
        VisibleRangePlugin
      );

      virtualTour.addEventListener("node-changed", ({ node }) => {
        callbacks.current.onStopChange(node.id);
      });

      markers.addEventListener("select-marker", ({ marker }) => {
        const ids = parseMarkerId(marker.id);
        if (ids) callbacks.current.onHotspot(ids.stopId, ids.hotspotId);
      });

      viewer.addEventListener("panorama-loaded", () => {
        range.setRangesFromPanoData();
      });

      viewer.addEventListener("position-updated", ({ position }) => {
        callbacks.current.onView?.((position.yaw * 180) / Math.PI);
      });
      viewer.addEventListener("ready", () => {
        callbacks.current.onView?.((viewer.getPosition().yaw * 180) / Math.PI);
      });

      viewer.addEventListener("click", ({ data }) => {
        if (data.rightclick) return;
        callbacks.current.onViewerClick?.(
          signedYaw(data.yaw),
          toDegrees(data.pitch)
        );
      });

      controllerRef.current = {
        goTo: (stopId) => {
          const stop = stopById.get(stopId);
          if (!stop) return;
          void virtualTour.setCurrentNode(stopId, {
            rotateTo: { yaw: toRadians(stop.startYaw), pitch: 0 },
          });
        },
        // A smooth turn, so the buyer sees where the thing is.
        // The visible-range plugin clamps pitch to the photo.
        lookAt: async (yaw, pitch) => {
          await viewer.animate({
            yaw: toRadians(yaw),
            pitch: toRadians(pitch),
            speed: 650,
          });
        },
      };

      // With ?dev=1 the viewer is reachable from the browser console
      // as window.__tourViewer, handy for testing and debugging.
      if (new URLSearchParams(window.location.search).has("dev")) {
        (window as unknown as { __tourViewer?: unknown }).__tourViewer =
          viewer;
      }

      destroy = () => viewer.destroy();
    }

    start().catch((error: unknown) => {
      console.error("Tour viewer failed to start", error);
    });

    return () => {
      cancelled = true;
      controllerRef.current = null;
      destroy?.();
    };
  }, [tour, controllerRef]);

  return <div ref={containerRef} className="tour-viewer" />;
}
