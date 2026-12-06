import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arrivalYaw,
  bearing,
  fitHeading,
  roomAt,
  wrap,
  yawTo,
  type Mark,
  type Pt,
} from "./plan";

const near = (a: number, b: number, tol = 0.01) =>
  assert.ok(Math.abs(wrap(a - b)) <= tol, `${a} is not near ${b}`);

/** Marks as a phone would see them from `spot` facing `heading`. */
function seen(spot: Pt, heading: number, points: Pt[], stretch = 1): Mark[] {
  return points.map((p) => ({ ...p, yaw: yawTo(spot, p, heading) / stretch }));
}

const corners: Pt[] = [
  { x: 0, y: 0 },
  { x: 5, y: 0.4 },
  { x: 4.6, y: 4 },
  { x: 0.3, y: 3.8 },
];

test("wrap keeps angles in (-180, 180]", () => {
  assert.equal(wrap(190), -170);
  assert.equal(wrap(-190), 170);
  assert.equal(wrap(180), 180);
  assert.equal(wrap(-180), 180);
  assert.equal(wrap(540), 180);
  assert.equal(wrap(0), 0);
});

test("bearing is clockwise from the top of the plan", () => {
  const o = { x: 0, y: 0 };
  near(bearing(o, { x: 0, y: -1 }), 0);
  near(bearing(o, { x: 1, y: 0 }), 90);
  near(bearing(o, { x: 0, y: 1 }), 180);
  near(bearing(o, { x: -1, y: 0 }), -90);
});

test("no landmarks means no heading", () => {
  const fit = fitHeading({ x: 1, y: 1 }, []);
  assert.equal(fit.heading, null);
  assert.equal(fit.quality, "none");
});

test("one landmark gives a heading but no check", () => {
  const spot = { x: 2, y: 2 };
  const fit = fitHeading(spot, seen(spot, 37, [corners[1]]));
  near(fit.heading!, 37);
  assert.equal(fit.quality, "single");
});

test("consistent landmarks give a good score", () => {
  const spot = { x: 2, y: 1.8 };
  const fit = fitHeading(spot, seen(spot, -120, corners));
  near(fit.heading!, -120);
  assert.equal(fit.quality, "good");
  assert.ok(fit.spread! < 0.01);
  assert.equal(fit.scale, null);
});

test("a wrong sweep angle is spotted and the fix is measured", () => {
  const spot = { x: 2.2, y: 2 };
  // The importer guessed 314 deg but the turn was really 360.
  const stretch = 360 / 314;
  const fit = fitHeading(spot, seen(spot, 15, corners, stretch));
  assert.equal(fit.quality, "bad");
  assert.ok(fit.scale !== null);
  assert.ok(Math.abs(fit.scale! - stretch) < 0.01, `scale ${fit.scale}`);
  assert.ok(fit.spreadIfFixed! < 0.5);
});

test("a misplaced landmark is flagged", () => {
  const spot = { x: 2, y: 2 };
  const marks = seen(spot, 10, corners.slice(0, 2));
  marks[1] = { ...marks[1], yaw: marks[1].yaw + 6 };
  const fit = fitHeading(spot, marks);
  assert.equal(fit.quality, "check");
});

test("walking through a door keeps the real-world direction", () => {
  // Facing yaw 90 in a photo that faces bearing 0 means facing east.
  // In a photo that faces east, east is yaw 0.
  near(arrivalYaw(0, 90, 90), 0);
  near(arrivalYaw(170, 30, -160), 0);
});

test("roomAt prefers the smaller of two overlapping rooms", () => {
  const rooms = [
    { id: "house", x: 0, y: 0, w: 10, d: 8 },
    { id: "wc", x: 1, y: 1, w: 2, d: 2 },
  ];
  assert.equal(roomAt(rooms, { x: 2, y: 2 })?.id, "wc");
  assert.equal(roomAt(rooms, { x: 6, y: 6 })?.id, "house");
  assert.equal(roomAt(rooms, { x: 12, y: 2 }), undefined);
});
