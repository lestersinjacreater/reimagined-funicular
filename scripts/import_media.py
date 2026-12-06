#!/usr/bin/env python3
"""Turn a phone's photos and videos into web-ready tour media.

Reads the originals in raw/<slug>/ and writes:
  public/tours/<slug>/...           web copies, thumbnails, posters
  content/tours/<slug>.media.json   what was imported (the Studio reads it)

It sorts files by itself: wide images (2:1 or wider) are panoramas,
other images are photos, videos become clips. Every output is
re-encoded without metadata, so GPS locations never leave your
machine. The useful parts are kept first: capture time, and for
phones that record them, the exact panorama shape and compass
heading (Google's "GPano" XMP fields).

Usage:
  python3 scripts/import_media.py SLUG
  python3 scripts/import_media.py SLUG --only kitchen --sweep 360
  python3 scripts/import_media.py SLUG --cover living
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

from PIL import Image, ImageOps

try:  # iPhones save HEIC by default
    from pillow_heif import register_heif_opener

    register_heif_opener()
    HEIF = True
except ImportError:  # pragma: no cover - depends on the machine
    HEIF = False

ROOT = Path(__file__).resolve().parent.parent
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".3gp", ".webm", ".mkv"}
HEIF_EXT = {".heic", ".heif"}

MAX_FULL_WIDTH = 5760  # keeps the viewer's canvas under iOS limits
PHOTO_LONG_SIDE = 2400
THUMB_WIDTH = 480
QUALITY = 82
PANO_RATIO = 2.0  # width / height at which an image is a panorama
COVER_SIZE = (1200, 630)  # what WhatsApp and others show in previews


def fail(message: str) -> None:
    print(f"Error: {message}", file=sys.stderr)
    sys.exit(1)


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60]
    return slug or "item"


def signature(path: Path) -> str:
    stat = path.stat()
    return f"{stat.st_size}-{int(stat.st_mtime)}"


# ---------------------------------------------------------------- metadata


def exif_time(img: Image.Image) -> str | None:
    """Capture time as local time, e.g. 2026-12-06T16:10:00."""
    exif = img.getexif()
    raw = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
    if not isinstance(raw, str):
        return None
    match = re.match(r"(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})", raw)
    if not match:
        return None
    y, mo, d, h, mi, s = match.groups()
    return f"{y}-{mo}-{d}T{h}:{mi}:{s}"


GPANO_KEYS = (
    "FullPanoWidthPixels",
    "FullPanoHeightPixels",
    "CroppedAreaImageWidthPixels",
    "CroppedAreaImageHeightPixels",
    "CroppedAreaLeftPixels",
    "CroppedAreaTopPixels",
    "PoseHeadingDegrees",
)


def read_gpano(img: Image.Image) -> dict[str, float]:
    """Panorama fields some phones store as XMP (attribute or tag form)."""
    xmp = img.info.get("xmp") or img.info.get("XML:com.adobe.xmp") or b""
    text = xmp.decode("utf-8", "ignore") if isinstance(xmp, bytes) else xmp
    found: dict[str, float] = {}
    for key in GPANO_KEYS:
        match = re.search(
            rf'GPano:{key}\s*=\s*"([-\d.]+)"|<GPano:{key}>\s*([-\d.]+)\s*<',
            text,
        )
        if match:
            found[key] = float(match.group(1) or match.group(2))
    return found


# ---------------------------------------------------------------- geometry


def centred_geometry(w: int, h: int, sweep: float) -> dict[str, int]:
    """Pano data for a strip covering `sweep` degrees, centred on yaw 0."""
    full_w = w if sweep >= 359.5 else round(w * 360 / sweep)
    full_w += full_w % 2
    full_h = full_w // 2
    if h > full_h:  # taller than 180 deg: the sweep must be wider
        full_h = h + h % 2
        full_w = max(full_w, full_h * 2)
    return {
        "fullWidth": full_w,
        "fullHeight": full_h,
        "croppedWidth": w,
        "croppedHeight": h,
        "croppedX": (full_w - w) // 2,
        "croppedY": (full_h - h) // 2,
    }


def xmp_geometry(w: int, h: int, gp: dict[str, float]) -> dict[str, int] | None:
    """Exact pano data from GPano fields, scaled to this image size."""
    need = GPANO_KEYS[:6]
    if any(k not in gp for k in need):
        return None
    crop_w = gp["CroppedAreaImageWidthPixels"]
    crop_h = gp["CroppedAreaImageHeightPixels"]
    if crop_w <= 0 or crop_h <= 0 or abs(h / w - crop_h / crop_w) > 0.02:
        return None  # the image was rotated or cropped since
    k = w / crop_w
    data = {
        "fullWidth": round(gp["FullPanoWidthPixels"] * k),
        "fullHeight": round(gp["FullPanoHeightPixels"] * k),
        "croppedWidth": w,
        "croppedHeight": h,
        "croppedX": round(gp["CroppedAreaLeftPixels"] * k),
        "croppedY": round(gp["CroppedAreaTopPixels"] * k),
    }
    data["croppedX"] = min(data["croppedX"], data["fullWidth"] - w)
    data["croppedY"] = min(data["croppedY"], data["fullHeight"] - h)
    if data["croppedX"] < 0 or data["croppedY"] < 0:
        return None
    return data


def sweep_of(data: dict[str, int]) -> float:
    return round(data["croppedWidth"] / data["fullWidth"] * 360, 2)


def scale_geometry(data: dict[str, int], k: float, w: int, h: int):
    out = {key: round(value * k) for key, value in data.items()}
    out["croppedWidth"], out["croppedHeight"] = w, h
    out["croppedX"] = max(0, min(out["croppedX"], out["fullWidth"] - w))
    out["croppedY"] = max(0, min(out["croppedY"], out["fullHeight"] - h))
    return out


# ------------------------------------------------------------------ images


def save_jpeg(img: Image.Image, path: Path) -> None:
    # No exif= or xmp= arguments: nothing from the phone is copied.
    img.save(path, "JPEG", quality=QUALITY, optimize=True, progressive=True)


def save_thumb(img: Image.Image, path: Path) -> None:
    thumb = img.copy()
    thumb.thumbnail((THUMB_WIDTH, THUMB_WIDTH * 4))
    save_jpeg(thumb, path)


def open_image(path: Path):
    """Opens an image upright, with metadata read before it is dropped."""
    if path.suffix.lower() in HEIF_EXT and not HEIF:
        raise RuntimeError("HEIC needs pillow-heif: pip install pillow-heif")
    with Image.open(path) as img:
        taken = exif_time(img)
        gpano = read_gpano(img)
        upright = ImageOps.exif_transpose(img).convert("RGB")
    return upright, taken, gpano


def import_image(path, media_id, out_dir, url, opts, previous=None):
    img, taken, gpano = open_image(path)
    if previous and not taken:
        taken = previous.get("takenAt")
    w, h = img.size
    is_pano = w / h >= PANO_RATIO or bool(gpano.get("FullPanoWidthPixels"))
    if not is_pano:
        img.thumbnail((PHOTO_LONG_SIDE, PHOTO_LONG_SIDE), Image.LANCZOS)
        save_jpeg(img, out_dir / f"{media_id}.jpg")
        save_thumb(img, out_dir / f"{media_id}.thumb.jpg")
        return {
            "id": media_id,
            "kind": "photo",
            "src": f"{url}/{media_id}.jpg",
            "thumb": f"{url}/{media_id}.thumb.jpg",
            "width": img.width,
            "height": img.height,
            "takenAt": taken,
        }

    # Panorama: work out its shape, then fit it under the size cap.
    if opts.get("sweep"):
        sweep_source = "manual"
        data = centred_geometry(w, h, opts["sweep"])
    else:
        data = xmp_geometry(w, h, gpano)
        sweep_source = "xmp"
        if data is None and previous and previous.get("sweepSource") == "manual":
            data = centred_geometry(w, h, previous["sweepDeg"])
            sweep_source = "manual"
        if data is None:
            sweep = min(360.0, w / h * opts["vfov"])
            data = centred_geometry(w, h, sweep)
            sweep_source = "estimate"

    k = min(1.0, (MAX_FULL_WIDTH - 4) / data["fullWidth"])
    if k < 1:
        size = (max(2, round(w * k)), max(2, round(h * k)))
        img = img.resize(size, Image.LANCZOS)
        if sweep_source == "xmp":
            data = scale_geometry(data, k, *img.size)
        else:
            data = centred_geometry(*img.size, sweep_of(data))
    save_jpeg(img, out_dir / f"{media_id}.jpg")
    save_thumb(img, out_dir / f"{media_id}.thumb.jpg")

    item = {
        "id": media_id,
        "kind": "pano",
        "src": f"{url}/{media_id}.jpg",
        "thumb": f"{url}/{media_id}.thumb.jpg",
        "width": img.width,
        "height": img.height,
        "takenAt": taken,
        "sweepDeg": sweep_of(data),
        "sweepSource": sweep_source,
        "panoData": data,
    }
    heading = gpano.get("PoseHeadingDegrees")
    if heading is None and previous:
        heading = previous.get("poseHeading")
    if heading is not None:
        item["poseHeading"] = heading
    return item


# ------------------------------------------------------------------ videos


def probe(path: Path) -> dict:
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json",
         "-show_format", "-show_streams", str(path)],
        capture_output=True, text=True, check=True,
    )
    return json.loads(result.stdout)


def video_time(info: dict, utc_offset: float) -> str | None:
    tags = {k.lower(): v for k, v in info.get("format", {}).get("tags", {}).items()}
    # iPhones store local time with its offset; prefer that.
    local = tags.get("com.apple.quicktime.creationdate")
    if local:
        match = re.match(r"(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})", local)
        if match:
            return f"{match.group(1)}T{match.group(2)}"
    created = tags.get("creation_time")
    if not created:
        return None
    try:
        when = dt.datetime.fromisoformat(created.replace("Z", "+00:00"))
    except ValueError:
        return None
    if when.tzinfo is not None:
        when = when.astimezone(dt.timezone(dt.timedelta(hours=utc_offset)))
    return when.strftime("%Y-%m-%dT%H:%M:%S")


def import_video(path, media_id, out_dir, url, opts, previous=None):
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        raise RuntimeError(
            "clips need ffmpeg: sudo apt-get install -y ffmpeg"
        )
    info = probe(path)
    taken = video_time(info, opts["utc_offset"])
    if previous and not taken:
        taken = previous.get("takenAt")
    out = out_dir / f"{media_id}.mp4"
    poster = out_dir / f"{media_id}.poster.jpg"
    # Long side at most 1280, even sizes, no metadata (no GPS).
    scale = (
        "scale='min(1280,iw)':'min(1280,ih)'"
        ":force_original_aspect_ratio=decrease,"
        "scale=trunc(iw/2)*2:trunc(ih/2)*2"
    )
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(path),
         "-map", "0:v:0", "-map", "0:a:0?", "-vf", scale,
         "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
         "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k",
         "-map_metadata", "-1", "-movflags", "+faststart", str(out)],
        check=True, capture_output=True,
    )
    result = probe(out)
    video = next(s for s in result["streams"] if s["codec_type"] == "video")
    duration = float(result["format"].get("duration", 0))
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-ss", f"{min(0.5, duration / 2):.2f}",
         "-i", str(out), "-frames:v", "1", "-q:v", "4", str(poster)],
        check=True, capture_output=True,
    )
    return {
        "id": media_id,
        "kind": "clip",
        "src": f"{url}/{media_id}.mp4",
        "poster": f"{url}/{media_id}.poster.jpg",
        "thumb": f"{url}/{media_id}.poster.jpg",
        "width": int(video["width"]),
        "height": int(video["height"]),
        "takenAt": taken,
        "durationS": round(duration, 1),
    }


# ------------------------------------------------------------------- cover


def make_cover(manifest: dict, media_id: str, out_dir: Path, url: str):
    item = next((i for i in manifest["items"] if i["id"] == media_id), None)
    if item is None or item["kind"] == "clip":
        fail(f"no photo or panorama called {media_id!r}")
    with Image.open(out_dir / Path(item["src"]).name) as img:
        cover = ImageOps.fit(img.convert("RGB"), COVER_SIZE, Image.LANCZOS)
    save_jpeg(cover, out_dir / "og.jpg")
    manifest["cover"] = {"src": f"{url}/og.jpg", "from": media_id}


# -------------------------------------------------------------------- main


def load_manifest(path: Path) -> dict:
    if path.exists():
        data = json.loads(path.read_text())
        data.setdefault("items", [])
        data.setdefault("errors", [])
        data.setdefault("cover", None)
        return data
    return {"version": 1, "items": [], "errors": [], "cover": None}


def write_manifest(path: Path, manifest: dict) -> None:
    order = {"pano": 0, "photo": 1, "clip": 2}
    manifest["items"].sort(key=lambda i: (order[i["kind"]], i["id"]))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, indent=2) + "\n")


def describe(error: Exception) -> str:
    """One readable line, including ffmpeg's own complaint."""
    if isinstance(error, subprocess.CalledProcessError) and error.stderr:
        err = error.stderr
        text = err.decode("utf-8", "ignore") if isinstance(err, bytes) else err
        lines = [line for line in text.strip().splitlines() if line.strip()]
        if lines:
            return lines[-1][:200]
    text = str(error).strip()
    return text.splitlines()[-1][:200] if text else type(error).__name__


def find_source(raw_dir: Path, out_dir: Path, item: dict) -> Path | None:
    original = raw_dir / item["original"]
    if original.exists():
        return original
    # Originals are git-ignored; fall back to the web copy.
    copy = out_dir / Path(item["src"]).name
    return copy if copy.exists() and item["kind"] != "clip" else None


def run(args) -> dict:
    root = Path(args.root).resolve()
    raw_dir = root / "raw" / args.slug
    out_dir = root / "public" / "tours" / args.slug
    manifest_path = root / "content" / "tours" / f"{args.slug}.media.json"
    url = f"/tours/{args.slug}"
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest(manifest_path)
    opts = {"sweep": args.sweep, "vfov": args.vfov, "utc_offset": args.utc_offset}
    by_original = {i["original"]: i for i in manifest["items"]}
    summary = {"imported": [], "skipped": 0, "errors": []}

    if args.cover:
        make_cover(manifest, args.cover, out_dir, url)
        write_manifest(manifest_path, manifest)
        return {**summary, "cover": manifest["cover"]}

    if args.only:
        item = next(
            (i for i in manifest["items"]
             if args.only in (i["id"], i["original"])),
            None,
        )
        if item is None:
            fail(f"nothing imported yet called {args.only!r}")
        source = find_source(raw_dir, out_dir, item)
        if source is None:
            fail(f"can't find the original of {args.only!r}")
        new = import_image(source, item["id"], out_dir, url, opts, item)
        new["original"] = item["original"]
        new["signature"] = item.get("signature")
        new["updated"] = int(time.time())
        manifest["items"] = [new if i is item else i for i in manifest["items"]]
        write_manifest(manifest_path, manifest)
        summary["imported"].append(item["id"])
        return summary

    files = sorted(
        p for p in raw_dir.glob("*")
        if p.is_file() and not p.name.startswith(".")
        and p.suffix.lower() in IMAGE_EXT | VIDEO_EXT
    ) if raw_dir.exists() else []
    taken_ids = {i["id"] for i in manifest["items"]}
    manifest["errors"] = []

    for path in files:
        previous = by_original.get(path.name)
        sig = signature(path)
        if previous and previous.get("signature") == sig and not args.force:
            summary["skipped"] += 1
            continue
        if previous:
            media_id = previous["id"]
        else:
            base = media_id = slugify(path.stem)
            n = 2
            while media_id in taken_ids:
                media_id, n = f"{base}-{n}", n + 1
        try:
            if path.suffix.lower() in VIDEO_EXT:
                item = import_video(path, media_id, out_dir, url, opts, previous)
            else:
                item = import_image(path, media_id, out_dir, url, opts, previous)
        except Exception as error:  # report and carry on with the rest
            message = describe(error)
            manifest["errors"].append({"original": path.name, "error": message})
            summary["errors"].append({"original": path.name, "error": message})
            continue
        item["original"] = path.name
        item["signature"] = sig
        item["updated"] = int(time.time())
        taken_ids.add(media_id)
        manifest["items"] = [i for i in manifest["items"] if i["id"] != media_id]
        manifest["items"].append(item)
        summary["imported"].append(media_id)

    write_manifest(manifest_path, manifest)
    if not files:
        summary["note"] = f"No photos or videos in raw/{args.slug}/ yet."
    return summary


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("slug", help="the tour's name, e.g. kilimani-3br")
    parser.add_argument("--only", help="re-import one item (id or file name)")
    parser.add_argument("--sweep", type=float,
                        help="degrees the panorama covers, with --only")
    parser.add_argument("--cover", metavar="MEDIA_ID",
                        help="make the 1200x630 link-preview image")
    parser.add_argument("--force", action="store_true",
                        help="re-import files that haven't changed")
    parser.add_argument("--vfov", type=float, default=68.0,
                        help="assumed height of a pano in degrees (default 68)")
    parser.add_argument("--utc-offset", type=float, default=3.0,
                        help="hours from UTC for video times (Nairobi: 3)")
    parser.add_argument("--root", default=str(ROOT), help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", args.slug):
        fail("the slug may only use a-z, 0-9 and dashes")
    if args.sweep is not None and not (10 <= args.sweep <= 360):
        fail("--sweep must be between 10 and 360")
    if args.sweep is not None and not args.only:
        fail("--sweep goes with --only (one panorama at a time)")
    print(json.dumps(run(args), indent=2))


if __name__ == "__main__":
    main()
