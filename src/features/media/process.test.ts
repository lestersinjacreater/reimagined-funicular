import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  MAX_FULL_WIDTH,
  MAX_WEB_BYTES,
  cleanVideo,
  exifTime,
  isHeic,
  localTime,
  makeCover,
  processImage,
} from "./process";

const fixture = (name: string) =>
  readFileSync(path.join(process.cwd(), "src/features/media/__fixtures__", name));

/** No EXIF (so no GPS) and no XMP may survive into a web copy. */
async function assertClean(image: Buffer) {
  const meta = await sharp(image).metadata();
  assert.equal(meta.exif, undefined, "EXIF survived");
  assert.equal(meta.xmp, undefined, "XMP survived");
}

test("phone panorama with GPano data keeps its exact shape", async () => {
  const input = fixture("pano-gpano.jpg");
  assert.equal(exifTime((await sharp(input).metadata()).exif), "2026-12-06T16:10:00");
  const out = await processImage(input);
  assert.equal(out.kind, "pano");
  assert.equal(out.sweepSource, "xmp");
  assert.equal(out.sweepDeg, 360);
  assert.equal(out.takenAt, "2026-12-06T16:10:00");
  assert.equal(out.poseHeading, 75.5);
  // The phone's off-centre crop is kept exactly.
  assert.deepEqual(out.panoData, {
    fullWidth: 800,
    fullHeight: 400,
    croppedWidth: 800,
    croppedHeight: 180,
    croppedX: 0,
    croppedY: 104,
  });
  await assertClean(out.web);
  await assertClean(out.thumb);
});

test("iPhone HEIC panorama is decoded, estimated and stripped", async () => {
  const input = fixture("pano-iphone.heic");
  assert.equal(isHeic(input), true);
  const out = await processImage(input);
  assert.equal(out.kind, "pano");
  assert.equal(out.sweepSource, "estimate");
  assert.ok(Math.abs(out.sweepDeg! - (600 / 140) * 68) < 0.5, `sweep ${out.sweepDeg}`);
  assert.equal(out.takenAt, "2026-12-06T16:20:05");
  await assertClean(out.web);
});

test("the sweep fix re-shapes a panorama", async () => {
  const first = await processImage(fixture("pano-iphone.heic"));
  const fixed = await processImage(first.web, { sweep: 360 });
  assert.equal(fixed.sweepSource, "manual");
  assert.equal(fixed.sweepDeg, 360);
  assert.equal(fixed.panoData!.fullWidth, fixed.width);
});

test("a photo stored sideways comes out upright", async () => {
  const out = await processImage(fixture("photo-sideways.jpg"));
  assert.equal(out.kind, "photo");
  assert.deepEqual([out.width, out.height], [400, 300]);
  assert.equal(out.takenAt, "2026-12-06T09:05:00");
  await assertClean(out.web);
});

test("a huge panorama is capped for phones", async () => {
  const big = await sharp({
    create: { width: 12000, height: 2000, channels: 3, background: "#203040" },
  })
    .jpeg()
    .toBuffer();
  const out = await processImage(big);
  assert.ok(out.panoData!.fullWidth <= MAX_FULL_WIDTH, `${out.panoData!.fullWidth}`);
});

test("a very detailed panorama still fits in one response", async () => {
  // Random noise doesn't compress: the worst case for file size.
  const w = 6000;
  const h = 1300;
  const noise = Buffer.alloc(w * h * 3);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24;
  const input = await sharp(noise, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
  const out = await processImage(input);
  assert.ok(out.web.length <= MAX_WEB_BYTES, `web copy is ${out.web.length} bytes`);
  const meta = await sharp(out.web).metadata();
  assert.deepEqual([meta.width, meta.height], [out.width, out.height]);
  assert.equal(out.panoData!.croppedWidth, out.width);
  assert.ok(out.panoData!.fullWidth <= MAX_FULL_WIDTH);
});

test("cover is 1200 x 630", async () => {
  const out = await processImage(fixture("pano-gpano.jpg"));
  const cover = await sharp(await makeCover(out.web)).metadata();
  assert.deepEqual([cover.width, cover.height], [1200, 630]);
});

test("video loses its location but keeps its capture time", () => {
  const input = fixture("clip-with-location.mov");
  assert.ok(input.includes("036.8219"), "fixture should carry a location");
  const { data, createdUtc } = cleanVideo(input);
  assert.equal(data.length, input.length, "nothing else in the file moves");
  assert.ok(!data.includes("036.8219"), "location survived");
  assert.equal(createdUtc?.toISOString(), "2026-12-06T13:30:00.000Z");
  assert.equal(localTime(createdUtc), "2026-12-06T16:30:00");
});

test("a non-video is refused", () => {
  assert.throws(() => cleanVideo(Buffer.from("definitely not a video file")));
});
