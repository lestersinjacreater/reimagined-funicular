import sharp from "sharp";
import heicConvert from "heic-convert";
import type { PanoData } from "@/features/content/schema";

/**
 * Turns phone files into web-ready media, on the server.
 *
 * Every output is re-encoded without metadata, so GPS locations never
 * go online. The useful parts are read first: capture time, and for
 * phones that record them, the panorama's exact shape and compass
 * heading (Google's "GPano" XMP fields).
 */

export const MAX_FULL_WIDTH = 5760; // keeps the viewer under iOS limits
export const PHOTO_LONG_SIDE = 2400;
export const THUMB_WIDTH = 480;
export const QUALITY = 82;
export const PANO_RATIO = 2; // width / height at which an image is a pano
export const DEFAULT_VFOV = 68; // assumed height of a phone pano, degrees
export const COVER_SIZE = { width: 1200, height: 630 };

const round2 = (v: number) => Math.round(v * 100) / 100;

// ------------------------------------------------------------ EXIF time

/** "Exif\0\0" + TIFF block -> local capture time, e.g. 2026-12-06T16:10:00 */
export function exifTime(exif?: Buffer): string | null {
  if (!exif || exif.length < 14) return null;
  try {
    const base = exif.subarray(0, 6).toString("latin1") === "Exif\0\0" ? 6 : 0;
    const order = exif.subarray(base, base + 2).toString("latin1");
    if (order !== "II" && order !== "MM") return null;
    const le = order === "II";
    const u16 = (o: number) => (le ? exif.readUInt16LE(base + o) : exif.readUInt16BE(base + o));
    const u32 = (o: number) => (le ? exif.readUInt32LE(base + o) : exif.readUInt32BE(base + o));

    const entries = (ifd: number) => {
      const found = new Map<number, { type: number; count: number; at: number }>();
      if (base + ifd + 2 > exif.length) return found;
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (base + e + 12 > exif.length) break;
        found.set(u16(e), { type: u16(e + 2), count: u32(e + 4), at: e + 8 });
      }
      return found;
    };
    const ascii = (entry?: { type: number; count: number; at: number }) => {
      if (!entry || entry.type !== 2) return null;
      const start = entry.count > 4 ? u32(entry.at) : entry.at;
      if (base + start + entry.count > exif.length) return null;
      return exif.subarray(base + start, base + start + entry.count).toString("latin1");
    };

    const ifd0 = entries(u32(4));
    const exifIfd = ifd0.get(0x8769);
    const raw =
      (exifIfd ? ascii(entries(u32(exifIfd.at)).get(0x9003)) : null) ?? ascii(ifd0.get(0x0132));
    const m = raw && /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw);
    return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ GPano XMP

const GPANO_KEYS = [
  "FullPanoWidthPixels",
  "FullPanoHeightPixels",
  "CroppedAreaImageWidthPixels",
  "CroppedAreaImageHeightPixels",
  "CroppedAreaLeftPixels",
  "CroppedAreaTopPixels",
  "PoseHeadingDegrees",
] as const;

export type Gpano = Partial<Record<(typeof GPANO_KEYS)[number], number>>;

export function readGpano(xmp?: Buffer): Gpano {
  const text = xmp ? xmp.toString("utf8") : "";
  const found: Gpano = {};
  for (const key of GPANO_KEYS) {
    const m = new RegExp(`GPano:${key}\\s*=\\s*"([-\\d.]+)"|<GPano:${key}>\\s*([-\\d.]+)\\s*<`).exec(text);
    if (m) found[key] = Number(m[1] ?? m[2]);
  }
  return found;
}

// ------------------------------------------------------------- geometry

/** Pano data for a strip covering `sweep` degrees, centred on yaw 0. */
export function centredGeometry(w: number, h: number, sweep: number): PanoData {
  let fullWidth = sweep >= 359.5 ? w : Math.round((w * 360) / sweep);
  fullWidth += fullWidth % 2;
  let fullHeight = Math.floor(fullWidth / 2);
  if (h > fullHeight) {
    fullHeight = h + (h % 2);
    fullWidth = Math.max(fullWidth, fullHeight * 2);
  }
  return {
    fullWidth,
    fullHeight,
    croppedWidth: w,
    croppedHeight: h,
    croppedX: Math.floor((fullWidth - w) / 2),
    croppedY: Math.floor((fullHeight - h) / 2),
  };
}

/** Exact pano data from GPano fields, scaled to this image's size. */
export function xmpGeometry(w: number, h: number, gp: Gpano): PanoData | null {
  const need = GPANO_KEYS.slice(0, 6);
  if (need.some((k) => gp[k] === undefined)) return null;
  const cropW = gp.CroppedAreaImageWidthPixels!;
  const cropH = gp.CroppedAreaImageHeightPixels!;
  if (cropW <= 0 || cropH <= 0 || Math.abs(h / w - cropH / cropW) > 0.02) return null;
  const k = w / cropW;
  const fullWidth = Math.round(gp.FullPanoWidthPixels! * k);
  const fullHeight = Math.round(gp.FullPanoHeightPixels! * k);
  const croppedX = Math.min(Math.round(gp.CroppedAreaLeftPixels! * k), fullWidth - w);
  const croppedY = Math.min(Math.round(gp.CroppedAreaTopPixels! * k), fullHeight - h);
  if (croppedX < 0 || croppedY < 0) return null;
  return { fullWidth, fullHeight, croppedWidth: w, croppedHeight: h, croppedX, croppedY };
}

export const sweepOf = (d: PanoData) => round2((d.croppedWidth / d.fullWidth) * 360);

function scaleGeometry(d: PanoData, k: number, w: number, h: number): PanoData {
  const fullWidth = Math.round(d.fullWidth * k);
  const fullHeight = Math.round(d.fullHeight * k);
  return {
    fullWidth,
    fullHeight,
    croppedWidth: w,
    croppedHeight: h,
    croppedX: Math.max(0, Math.min(Math.round(d.croppedX * k), fullWidth - w)),
    croppedY: Math.max(0, Math.min(Math.round(d.croppedY * k), fullHeight - h)),
  };
}

// ------------------------------------------------------------- decoding

/** HEIC/HEIF (iPhone photos), which sharp's prebuilt binaries can't decode. */
export function isHeic(buf: Buffer): boolean {
  if (buf.length < 16 || buf.subarray(4, 8).toString("latin1") !== "ftyp") return false;
  const size = Math.min(buf.readUInt32BE(0), buf.length, 64);
  const brands = buf.subarray(8, size).toString("latin1");
  if (/avif|avis/.test(brands)) return false;
  return /heic|heix|hevc|hevx|heim|heis|mif1|msf1/.test(brands);
}

const jpeg = (img: ReturnType<typeof sharp>, quality = QUALITY) =>
  img.jpeg({ quality, progressive: true, mozjpeg: true });

/** Vercel can't send more than 4.5 MB at once, so web copies stay under this. */
export const MAX_WEB_BYTES = 3_800_000;

/**
 * Encodes at the best quality that fits under MAX_WEB_BYTES, stepping
 * quality down first and size second. Real photos fit at the first try.
 */
async function encodeFitting(make: (scale: number) => ReturnType<typeof sharp>) {
  for (let scale = 1; scale > 0.15; scale *= 0.8) {
    for (const quality of [QUALITY, 70, 58]) {
      const { data, info } = await jpeg(make(scale), quality).toBuffer({ resolveWithObject: true });
      if (data.length <= MAX_WEB_BYTES) return { data, width: info.width, height: info.height, scale };
    }
  }
  throw new Error("This image is too detailed to store. Try a smaller photo.");
}

export type ImageResult = {
  kind: "pano" | "photo";
  width: number;
  height: number;
  takenAt: string | null;
  sweepDeg?: number;
  sweepSource?: "xmp" | "estimate" | "manual";
  panoData?: PanoData;
  poseHeading?: number;
  web: Buffer;
  thumb: Buffer;
};

/**
 * One photo or panorama. `sweep` forces a panorama's horizontal
 * coverage (the Studio's sweep fix); `vfov` is the assumed height.
 */
export async function processImage(
  input: Buffer,
  opts: { sweep?: number; vfov?: number } = {}
): Promise<ImageResult> {
  const head = await sharp(input, { failOn: "none" }).metadata();
  const takenAt = exifTime(head.exif);
  const gp = readGpano(head.xmp);

  let source = input;
  let upright: ReturnType<typeof sharp>;
  let w: number;
  let h: number;
  if (isHeic(input)) {
    source = Buffer.from(await heicConvert({ buffer: input, format: "JPEG", quality: 0.95 }));
    const meta = await sharp(source).metadata();
    upright = sharp(source); // libheif already applied the rotation
    w = meta.width!;
    h = meta.height!;
  } else {
    upright = sharp(input, { failOn: "none" }).rotate();
    const sideways = (head.orientation ?? 1) >= 5;
    w = sideways ? head.height! : head.width!;
    h = sideways ? head.width! : head.height!;
  }
  if (!w || !h) throw new Error("Can't read this image.");

  const isPano = w / h >= PANO_RATIO || gp.FullPanoWidthPixels !== undefined;
  if (!isPano) {
    const web = await encodeFitting((scale) => {
      const side = Math.round(PHOTO_LONG_SIDE * scale);
      return upright.clone().resize({ width: side, height: side, fit: "inside", withoutEnlargement: true });
    });
    const thumb = await jpeg(sharp(web.data).resize({ width: THUMB_WIDTH })).toBuffer();
    return { kind: "photo", width: web.width, height: web.height, takenAt, web: web.data, thumb };
  }

  // Panorama: work out its shape, then fit it under the size cap.
  let data: PanoData;
  let sweepSource: ImageResult["sweepSource"];
  if (opts.sweep) {
    data = centredGeometry(w, h, opts.sweep);
    sweepSource = "manual";
  } else {
    const fromPhone = xmpGeometry(w, h, gp);
    if (fromPhone) {
      data = fromPhone;
      sweepSource = "xmp";
    } else {
      data = centredGeometry(w, h, Math.min(360, (w / h) * (opts.vfov ?? DEFAULT_VFOV)));
      sweepSource = "estimate";
    }
  }
  const k = Math.min(1, (MAX_FULL_WIDTH - 4) / data.fullWidth);
  const web = await encodeFitting((scale) =>
    upright.clone().resize({
      width: Math.max(2, Math.round(w * k * scale)),
      height: Math.max(2, Math.round(h * k * scale)),
      fit: "fill",
    })
  );
  // Re-work the shape for the size the photo ended up at.
  const finalK = (k * web.width) / Math.max(1, Math.round(w * k));
  if (web.width !== w || web.height !== h) {
    data =
      sweepSource === "xmp"
        ? scaleGeometry(data, finalK, web.width, web.height)
        : centredGeometry(web.width, web.height, sweepOf(data));
  }
  const thumb = await jpeg(sharp(web.data).resize({ width: THUMB_WIDTH })).toBuffer();
  return {
    kind: "pano",
    width: web.width,
    height: web.height,
    takenAt,
    sweepDeg: sweepOf(data),
    sweepSource,
    panoData: data,
    poseHeading: gp.PoseHeadingDegrees,
    web: web.data,
    thumb,
  };
}

/** The 1200x630 picture WhatsApp and others show in link previews. */
export async function makeCover(image: Buffer): Promise<Buffer> {
  return jpeg(
    sharp(image).resize({ ...COVER_SIZE, fit: "cover", position: "centre" })
  ).toBuffer();
}

/** A browser-made video frame, cleaned and kept small. */
export async function makePoster(image: Buffer): Promise<Buffer> {
  return jpeg(
    sharp(image).resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
  ).toBuffer();
}

// --------------------------------------------------------------- videos

const METADATA_BOXES = new Set(["udta", "meta", "uuid"]);

/**
 * Removes location and other metadata from an MP4/MOV without
 * re-encoding: metadata boxes are turned into empty "free" boxes of
 * the same size, so nothing else in the file moves.
 */
export function cleanVideo(input: Buffer): { data: Buffer; createdUtc: Date | null } {
  const data = Buffer.from(input);
  let createdUtc: Date | null = null;
  let sawFtyp = false;
  let sawMoov = false;

  const boxes = (start: number, end: number) => {
    const list: { type: string; at: number; header: number; size: number }[] = [];
    let at = start;
    while (at + 8 <= end) {
      let size = data.readUInt32BE(at);
      const type = data.subarray(at + 4, at + 8).toString("latin1");
      let header = 8;
      if (size === 1) {
        if (at + 16 > end) break;
        size = Number(data.readBigUInt64BE(at + 8));
        header = 16;
      } else if (size === 0) {
        size = end - at;
      }
      if (size < header || at + size > end) break;
      list.push({ type, at, header, size });
      at += size;
    }
    return list;
  };

  const blank = (box: { at: number; size: number; header: number }) => {
    data.write("free", box.at + 4, "latin1");
    data.fill(0, box.at + box.header, box.at + box.size);
  };

  for (const top of boxes(0, data.length)) {
    if (top.type === "ftyp") sawFtyp = true;
    if (METADATA_BOXES.has(top.type)) blank(top);
    if (top.type !== "moov") continue;
    sawMoov = true;
    for (const child of boxes(top.at + top.header, top.at + top.size)) {
      if (child.type === "mvhd") {
        const body = child.at + child.header;
        const version = data[body];
        const seconds =
          version === 1 ? Number(data.readBigUInt64BE(body + 4)) : data.readUInt32BE(body + 4);
        // Seconds since 1904-01-01 UTC; 0 means "unknown".
        if (seconds > 0) createdUtc = new Date((seconds - 2082844800) * 1000);
      }
      if (METADATA_BOXES.has(child.type)) blank(child);
      if (child.type === "trak") {
        for (const grand of boxes(child.at + child.header, child.at + child.size)) {
          if (METADATA_BOXES.has(grand.type)) blank(grand);
        }
      }
    }
  }
  if (!sawFtyp || !sawMoov) throw new Error("This isn't an MP4 or MOV video.");
  return { data, createdUtc };
}

/** UTC -> local time string; Kenya is UTC+3 all year. */
export function localTime(utc: Date | null, offsetHours = 3): string | null {
  if (!utc || Number.isNaN(utc.getTime())) return null;
  return new Date(utc.getTime() + offsetHours * 3600_000).toISOString().slice(0, 19);
}
