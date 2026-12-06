"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import type { PanoData } from "@/features/content/schema";

export type PanoMarker = {
  id: string;
  yaw: number;
  pitch: number;
  html: string;
  tooltip?: string;
};

export type StudioPanoHandle = {
  getView: () => { yaw: number; pitch: number } | null;
};

type Props = {
  src: string;
  panoData?: PanoData;
  startYaw: number;
  markers: PanoMarker[];
  picking: boolean;
  onPick: (yaw: number, pitch: number) => void;
  onView?: (yaw: number) => void;
  onMarker?: (id: string) => void;
  ref?: Ref<StudioPanoHandle>;
};

const deg = (rad: number) => (rad * 180) / Math.PI;
const signed = (d: number) => {
  const m = ((d % 360) + 360) % 360;
  return Math.round((m > 180 ? m - 360 : m) * 10) / 10;
};

type ViewerBits = {
  viewer: import("@photo-sphere-viewer/core").Viewer;
  markers: import("@photo-sphere-viewer/markers-plugin").MarkersPlugin;
};

/**
 * One panorama for editing. Clicks report yaw/pitch (degrees) while
 * `picking`; markers show landmarks and details. The parent gives it
 * a key per photo, so a new photo means a fresh viewer.
 */
export function StudioPano({
  src,
  panoData,
  startYaw,
  markers,
  picking,
  onPick,
  onView,
  onMarker,
  ref,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bits = useRef<ViewerBits | null>(null);
  const latest = useRef({ picking, onPick, onView, onMarker, markers });
  latest.current = { picking, onPick, onView, onMarker, markers };

  useImperativeHandle(ref, () => ({
    getView() {
      const viewer = bits.current?.viewer;
      if (!viewer) return null;
      const p = viewer.getPosition();
      return { yaw: signed(deg(p.yaw)), pitch: signed(deg(p.pitch)) };
    },
  }));

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;

    (async () => {
      const [core, markersModule, rangeModule] = await Promise.all([
        import("@photo-sphere-viewer/core"),
        import("@photo-sphere-viewer/markers-plugin"),
        import("@photo-sphere-viewer/visible-range-plugin"),
      ]);
      if (cancelled || !containerRef.current) return;
      const { MarkersPlugin } = markersModule;
      const { VisibleRangePlugin } = rangeModule;
      // Never zoom out past the photo's own height (no black bands).
      const tall = panoData
        ? (panoData.croppedHeight / panoData.fullHeight) * 180
        : 180;
      const maxFov = Math.max(32, Math.min(90, Math.floor(tall) - 2));
      const viewer = new core.Viewer({
        container: containerRef.current,
        panorama: src,
        panoData,
        navbar: false,
        defaultYaw: `${startYaw}deg`,
        defaultZoomLvl: 0,
        minFov: 30,
        maxFov,
        mousewheelCtrlKey: false,
        canvasBackground: "#000",
        plugins: [MarkersPlugin, VisibleRangePlugin.withConfig({ usePanoData: true })],
      });
      const markersPlugin = viewer.getPlugin<InstanceType<typeof MarkersPlugin>>(MarkersPlugin);
      const range = viewer.getPlugin<InstanceType<typeof VisibleRangePlugin>>(VisibleRangePlugin);
      bits.current = { viewer, markers: markersPlugin };
      (window as unknown as { __studioViewer?: unknown }).__studioViewer = viewer;

      viewer.addEventListener("panorama-loaded", () => range.setRangesFromPanoData());
      viewer.addEventListener("ready", () => {
        applyMarkers(markersPlugin, latest.current.markers);
        latest.current.onView?.(signed(deg(viewer.getPosition().yaw)));
      });
      viewer.addEventListener("position-updated", ({ position }) => {
        latest.current.onView?.(signed(deg(position.yaw)));
      });
      viewer.addEventListener("click", ({ data }) => {
        if (data.rightclick || !latest.current.picking) return;
        latest.current.onPick(signed(deg(data.yaw)), signed(deg(data.pitch)));
      });
      markersPlugin.addEventListener("select-marker", ({ marker }) => {
        if (!latest.current.picking) latest.current.onMarker?.(marker.id);
      });
      destroy = () => viewer.destroy();
    })().catch((error) => console.error("Studio viewer failed", error));

    return () => {
      cancelled = true;
      bits.current = null;
      destroy?.();
    };
    // A new photo remounts this component (see the parent's key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (bits.current) applyMarkers(bits.current.markers, markers);
  }, [markers]);

  return (
    <div className={picking ? "studio-pano is-picking" : "studio-pano"}>
      <div ref={containerRef} />
    </div>
  );
}

function applyMarkers(
  plugin: import("@photo-sphere-viewer/markers-plugin").MarkersPlugin,
  markers: PanoMarker[]
) {
  plugin.setMarkers(
    markers.map((m) => ({
      id: m.id,
      position: { yaw: `${m.yaw}deg`, pitch: `${m.pitch}deg` },
      html: m.html,
      anchor: "center center",
      tooltip: m.tooltip,
    }))
  );
}
