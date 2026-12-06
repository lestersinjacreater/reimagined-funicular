import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MediaManifest,
  TourDoc,
  type MediaItem,
} from "@/features/content/schema";
import { wrap, yawTo } from "@/features/geometry/plan";
import { checkTour, canPublish } from "@/features/studio/checks";
import { compileTour } from "./compile";

const pano = (id: string, takenAt: string): MediaItem => ({
  id,
  kind: "pano",
  src: `/tours/t/${id}.jpg`,
  thumb: `/tours/t/${id}.thumb.jpg`,
  width: 5756,
  height: 1247,
  takenAt,
  original: `${id}.jpg`,
  sweepDeg: 360,
  sweepSource: "manual",
  panoData: {
    fullWidth: 5756,
    fullHeight: 2878,
    croppedWidth: 5756,
    croppedHeight: 1247,
    croppedX: 0,
    croppedY: 815,
  },
});

const media = MediaManifest.parse({
  version: 1,
  items: [
    pano("p1", "2026-12-06T10:00:00"),
    pano("p2", "2026-12-07T16:10:00"),
    {
      id: "close",
      kind: "photo",
      src: "/tours/t/close.jpg",
      width: 1600,
      height: 1200,
      takenAt: "2026-12-06T10:05:00",
      original: "close.jpg",
    },
  ],
});

// Two rooms side by side with a door between them.
const at = (heading: number, from: { x: number; y: number }) =>
  (p: { x: number; y: number }) => yawTo(from, p, heading);
const s1 = { x: 1.5, y: 2 };
const s2 = { x: 5, y: 2 };
const door = { x: 3, y: 1.5 };
const cornerA = { x: 0, y: 0 };
const cornerB = { x: 6.5, y: 4 };

const doc = TourDoc.parse({
  version: 1,
  slug: "t",
  title: "Test flat",
  plan: {
    rooms: [
      { id: "living", name: "Living", x: 0, y: 0, w: 3, d: 4 },
      { id: "bed", name: "Bedroom", x: 3, y: 0, w: 3.5, d: 4 },
    ],
    doors: [{ id: "d1", ...door }],
  },
  spots: [
    {
      id: "a",
      name: "Living",
      pano: "p1",
      ...s1,
      landmarks: [
        { id: "l1", label: "door", ...door, yaw: at(20, s1)(door), pitch: 0 },
        { id: "l2", label: "corner", ...cornerA, yaw: at(20, s1)(cornerA), pitch: 0 },
      ],
      hotspots: [
        { id: "h1", kind: "photo", label: "Tiles", yaw: 0, pitch: 0, media: "close" },
        { id: "h2", kind: "photo", label: "Gone", yaw: 0, pitch: 0, media: "nope" },
      ],
    },
    {
      id: "b",
      name: "Bedroom",
      pano: "p2",
      ...s2,
      landmarks: [
        { id: "l3", label: "door", ...door, yaw: at(-75, s2)(door), pitch: 0 },
        { id: "l4", label: "corner", ...cornerB, yaw: at(-75, s2)(cornerB), pitch: 0 },
      ],
    },
    { id: "c", name: "No photo", pano: "missing", x: 1, y: 1 },
  ],
  connections: [{ a: "a", b: "b", via: "d1" }],
  story: ["b", "a", "c"],
});

test("compile works out headings, two-way arrows and rooms", () => {
  const tour = compileTour(doc, media);
  assert.deepEqual(tour.stops.map((s) => s.id), ["a", "b"]);
  const [a, b] = tour.stops;
  assert.ok(Math.abs(wrap(a.heading! - 20)) < 0.01);
  assert.ok(Math.abs(wrap(b.heading! + 75)) < 0.01);

  // Each arrow points at the door, as seen from its own photo.
  assert.equal(a.links.length, 1);
  assert.equal(b.links.length, 1);
  assert.ok(Math.abs(wrap(a.links[0].yaw - at(20, s1)(door))) < 0.01);
  assert.ok(Math.abs(wrap(b.links[0].yaw - at(-75, s2)(door))) < 0.01);

  assert.equal(a.roomName, "Living");
  assert.equal(a.areaM2, 12);
  assert.equal(b.areaM2, 14);
});

test("compile drops broken references instead of crashing", () => {
  const tour = compileTour(doc, media);
  assert.deepEqual(tour.stops[0].hotspots.map((h) => h.id), ["h1"]);
  assert.deepEqual(tour.story, ["b", "a"]);
  assert.equal(tour.ogImage, "/tours/t/p1.thumb.jpg");
  assert.deepEqual(tour.plan?.bounds, { minX: 0, minY: 0, maxX: 6.5, maxY: 4 });
});

test("checklist blocks publishing on errors and passes good spots", () => {
  const checks = checkTour(doc, media);
  assert.equal(canPublish(checks), false);
  assert.ok(checks.some((c) => c.level === "error" && c.spot === "c"));
  assert.ok(checks.some((c) => c.level === "ok" && c.spot === "a"));
  assert.ok(checks.some((c) => c.level === "error" && /missing media/.test(c.text)));
  assert.equal(canPublish(checkTour(fixedDoc(), media)), true);
});

test("tours saved with the old extras still load, and drop them", () => {
  const old = TourDoc.parse({
    version: 1,
    slug: "old",
    title: "Old",
    priceKes: 5000000,
    agentName: "A",
    whatsapp: "254700000000",
    facts: [{ label: "Beds", value: "2", source: "agent" }],
    spots: [
      {
        id: "a",
        name: "A",
        pano: "p1",
        x: 1,
        y: 1,
        hotspots: [
          { id: "h", kind: "photo", label: "X", yaw: 0, pitch: 0, source: "agent", media: "close" },
        ],
      },
    ],
  });
  assert.equal("priceKes" in old, false);
  assert.equal("whatsapp" in old, false);
  assert.equal("source" in old.spots[0].hotspots[0], false);
});

/** The test tour without its deliberate mistakes. */
function fixedDoc() {
  const [a, b] = doc.spots;
  return {
    ...doc,
    spots: [{ ...a, hotspots: a.hotspots.slice(0, 1) }, b],
  };
}
