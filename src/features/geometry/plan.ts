/**
 * Plan geometry. Pure functions, no React, easy to test.
 *
 * Plan: metres, x to the right, y downwards.
 * Bearing: degrees clockwise from the top of the plan.
 * Heading of a photo: the plan bearing its yaw 0 points at.
 * So a thing at bearing B appears in the photo at yaw B - heading.
 */

export type Pt = { x: number; y: number };

const RAD = Math.PI / 180;

/** Any angle to the range (-180, 180]. */
export function wrap(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  return m > 180 ? m - 360 : m;
}

export function bearing(from: Pt, to: Pt): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return wrap(Math.atan2(dx, -dy) / RAD);
}

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Average of angles that copes with the jump at +/-180. */
export function circularMean(degs: number[]): number {
  let sx = 0;
  let sy = 0;
  for (const d of degs) {
    sx += Math.cos(d * RAD);
    sy += Math.sin(d * RAD);
  }
  return wrap(Math.atan2(sy, sx) / RAD);
}

export type Mark = Pt & { yaw: number };

export type Quality = "none" | "single" | "good" | "check" | "bad";

export type HeadingFit = {
  /** Plan bearing of the photo's yaw 0, or null if unknown. */
  heading: number | null;
  /** Worst disagreement between landmarks, in degrees. */
  spread: number | null;
  quality: Quality;
  /** true sweep / current sweep, when the landmarks say it's off. */
  scale: number | null;
  /** Spread left over if that sweep fix were applied. */
  spreadIfFixed: number | null;
};

/** Spread limits for the accuracy score, in degrees. */
export const GOOD_SPREAD = 3;
export const CHECK_SPREAD = 8;

/**
 * Works out which way a photo faces from landmarks: things whose
 * plan position is known and whose yaw was tapped in the photo.
 * Two or more landmarks also give an accuracy check, and can
 * reveal a wrong sweep angle (the photo's angles are stretched).
 */
export function fitHeading(spot: Pt, marks: Mark[]): HeadingFit {
  const none: HeadingFit = {
    heading: null,
    spread: null,
    quality: "none",
    scale: null,
    spreadIfFixed: null,
  };
  const usable = marks.filter((m) => distance(spot, m) > 0.05);
  if (usable.length === 0) return none;

  const estimates = usable.map((m) => wrap(bearing(spot, m) - m.yaw));
  const heading = circularMean(estimates);
  if (usable.length === 1) {
    return { ...none, heading, quality: "single" };
  }

  let spread = 0;
  for (let i = 0; i < estimates.length; i++) {
    for (let j = i + 1; j < estimates.length; j++) {
      spread = Math.max(spread, Math.abs(wrap(estimates[i] - estimates[j])));
    }
  }
  const quality: Quality =
    spread <= GOOD_SPREAD ? "good" : spread <= CHECK_SPREAD ? "check" : "bad";

  // Sweep check: true bearing = h + s * yaw. Fit s by least squares,
  // with bearings unwrapped close to the s = 1 prediction.
  const yaws = usable.map((m) => m.yaw);
  const unwrapped = usable.map(
    (m) => heading + m.yaw + wrap(bearing(spot, m) - heading - m.yaw)
  );
  const n = yaws.length;
  const my = yaws.reduce((a, b) => a + b, 0) / n;
  const mb = unwrapped.reduce((a, b) => a + b, 0) / n;
  let cov = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    cov += (yaws[i] - my) * (unwrapped[i] - mb);
    varY += (yaws[i] - my) ** 2;
  }
  const yawRange = Math.max(...yaws) - Math.min(...yaws);
  let scale: number | null = null;
  let spreadIfFixed: number | null = null;
  if (yawRange >= 40 && varY > 0) {
    const s = cov / varY;
    const h = mb - s * my;
    let worst = 0;
    for (let i = 0; i < n; i++) {
      worst = Math.max(worst, Math.abs(unwrapped[i] - (h + s * yaws[i])));
    }
    if (s > 0.5 && s < 2 && Math.abs(s - 1) >= 0.03) {
      scale = s;
      spreadIfFixed = worst * 2;
    }
  }

  return { heading, spread, quality, scale, spreadIfFixed };
}

/** Yaw at which a plan point appears in a photo. */
export function yawTo(from: Pt, target: Pt, heading: number): number {
  return wrap(bearing(from, target) - heading);
}

/**
 * Which way to face after walking through a link, so the buyer
 * keeps looking the same way in the real house.
 */
export function arrivalYaw(
  fromHeading: number,
  fromYaw: number,
  toHeading: number
): number {
  return wrap(fromHeading + fromYaw - toHeading);
}

export type RoomBox = Pt & { id: string; w: number; d: number };

export function roomAt<T extends RoomBox>(rooms: T[], p: Pt): T | undefined {
  // Smallest room first, so a room inside another room wins.
  return [...rooms]
    .sort((a, b) => a.w * a.d - b.w * b.d)
    .find(
      (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.d
    );
}

export const areaM2 = (r: { w: number; d: number }) =>
  Math.round(r.w * r.d * 10) / 10;

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export function planBounds(points: Pt[], rooms: RoomBox[]): Bounds | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of rooms) xs.push(r.x, r.x + r.w), ys.push(r.y, r.y + r.d);
  for (const p of points) xs.push(p.x), ys.push(p.y);
  if (xs.length === 0) return null;
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  };
}

/** Plan heading from a phone's compass reading (rough indoors). */
export function headingFromCompass(poseHeading: number, northDeg: number) {
  return wrap(poseHeading - northDeg);
}
