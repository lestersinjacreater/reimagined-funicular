"""Builds the files the Studio test uploads, in a temporary folder.

Small, committed inputs are reused (samples/demo and the media test
fixtures); anything big or binary-awkward is generated here, so the
repo stays light:

  kitchen.jpg      phone pano WITH Google's GPano data   (samples/demo)
  bedroom.jpg      phone pano WITHOUT it (estimated)     (samples/demo)
  living-day.jpg   ordinary photo                        (samples/demo)
  IMG_7781.HEIC    iPhone-style HEIC photo               (generated)
  clip-gps.mov     clip with a GPS location tag          (fixture)
  big-pano.jpg     17 MB of noise: forces chunked upload (generated)
  notes.txt        not media: the Studio must skip it    (generated)
"""

from __future__ import annotations

import random
import shutil
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "samples" / "demo"
FIXTURES = ROOT / "src" / "features" / "media" / "__fixtures__"

# What the test expects back, kept next to the files that cause it.
CLIP_TAKEN_LOCAL = "2026-12-06T16:30:00"  # fixture: 13:30 UTC, Nairobi +3
CLIP_LOCATION_BITS = (b"036.8219", b"01.2921")


def make_upload_files() -> Path:
    folder = Path(tempfile.mkdtemp(prefix="tour-uploads-"))
    for name in ("kitchen.jpg", "bedroom.jpg", "living-day.jpg"):
        shutil.copy(SAMPLES / name, folder / name)
    shutil.copy(FIXTURES / "clip-with-location.mov", folder / "clip-gps.mov")

    import pillow_heif

    pillow_heif.register_heif_opener()
    photo = Image.new("RGB", (1200, 900), (196, 150, 110))
    for x in range(0, 1200, 60):  # a little detail so it isn't flat
        photo.paste((150, 110, 80), (x, 0, x + 30, 900))
    photo.save(folder / "IMG_7781.HEIC", quality=60)

    # Random noise barely compresses: about 17 MB as a JPEG, so it
    # needs six 3 MB upload pieces and a shrunk web copy.
    width, height = 9000, 1950
    rng = random.Random(7)
    noise = Image.frombytes("RGB", (width, height), rng.randbytes(width * height * 3))
    noise.save(folder / "big-pano.jpg", quality=92)

    (folder / "notes.txt").write_text("hello\n")
    return folder


if __name__ == "__main__":
    out = make_upload_files()
    for f in sorted(out.iterdir()):
        print(f"{f.stat().st_size:>10}  {f.name}")
    print(out)
