"""Tests for import_media.py. Run: npm run test:py"""

import contextlib
import io
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image

import import_media

GPANO = (
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF '
    'xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    '<rdf:Description xmlns:GPano="http://ns.google.com/photos/1.0/panorama/" '
    'GPano:FullPanoWidthPixels="4000" GPano:FullPanoHeightPixels="2000" '
    'GPano:CroppedAreaImageWidthPixels="4000" '
    'GPano:CroppedAreaImageHeightPixels="900" '
    'GPano:CroppedAreaLeftPixels="0" GPano:CroppedAreaTopPixels="520" '
    'GPano:PoseHeadingDegrees="75.5"/></rdf:RDF></x:xmpmeta>'
).encode()

HAS_FFMPEG = shutil.which("ffmpeg") and shutil.which("ffprobe")


def phone_exif(when="2026:12:06 16:10:00", orientation=None):
    exif = Image.Exif()
    exif[0x0132] = when
    exif.get_ifd(0x8769)[0x9003] = when
    # Where the photo was taken: this must never reach the web copy.
    exif[0x8825] = {1: "S", 2: (1.0, 17.0, 30.0), 3: "E", 4: (36.0, 47.0, 0.0)}
    if orientation:
        exif[0x0112] = orientation
    return exif


class ImportTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.raw = self.root / "raw" / "flat"
        self.raw.mkdir(parents=True)
        self.out = self.root / "public" / "tours" / "flat"

    def tearDown(self):
        shutil.rmtree(self.root)

    def run_import(self, *extra):
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            import_media.main(["flat", "--root", str(self.root), *extra])
        return json.loads(buffer.getvalue())

    def manifest(self):
        path = self.root / "content" / "tours" / "flat.media.json"
        data = json.loads(path.read_text())
        return data, {item["id"]: item for item in data["items"]}

    def assert_clean(self, path):
        with Image.open(path) as img:
            self.assertEqual(len(img.getexif()), 0, f"{path} kept EXIF")
            self.assertNotIn("xmp", img.info, f"{path} kept XMP")

    def make_phone_files(self):
        Image.new("RGB", (4000, 900), (90, 120, 150)).save(
            self.raw / "Living Room.jpg", exif=phone_exif(), xmp=GPANO
        )
        Image.new("RGB", (3000, 700), (150, 120, 90)).save(
            self.raw / "IMG_0042.HEIC", exif=phone_exif("2026:12:06 16:20:05")
        )
        # Stored sideways with "rotate 90" in EXIF, like a phone does.
        Image.new("RGB", (1200, 1600), (200, 200, 200)).save(
            self.raw / "tiles.jpg", exif=phone_exif(orientation=6)
        )
        (self.raw / "notes.txt").write_text("not media")

    def test_sorts_strips_and_keeps_the_useful_parts(self):
        self.make_phone_files()
        summary = self.run_import()
        self.assertEqual(sorted(summary["imported"]), ["img-0042", "living-room", "tiles"])
        self.assertEqual(summary["errors"], [])
        _, items = self.manifest()

        living = items["living-room"]
        self.assertEqual(living["kind"], "pano")
        self.assertEqual(living["sweepSource"], "xmp")
        self.assertEqual(living["poseHeading"], 75.5)
        self.assertEqual(living["takenAt"], "2026-12-06T16:10:00")
        # The phone's off-centre crop is kept exactly.
        self.assertEqual(living["panoData"]["croppedY"], 520)
        self.assertEqual(living["panoData"]["fullHeight"], 2000)
        self.assertEqual(living["sweepDeg"], 360)

        kitchen = items["img-0042"]
        self.assertEqual(kitchen["kind"], "pano")
        self.assertEqual(kitchen["sweepSource"], "estimate")
        self.assertAlmostEqual(kitchen["sweepDeg"], 3000 / 700 * 68, delta=0.5)
        self.assertEqual(kitchen["takenAt"], "2026-12-06T16:20:05")

        tiles = items["tiles"]
        self.assertEqual(tiles["kind"], "photo")
        self.assertEqual((tiles["width"], tiles["height"]), (1600, 1200))

        for name in ("living-room.jpg", "img-0042.jpg", "tiles.jpg", "tiles.thumb.jpg"):
            self.assert_clean(self.out / name)

    def test_second_run_skips_unchanged_files(self):
        self.make_phone_files()
        self.run_import()
        summary = self.run_import()
        self.assertEqual(summary["imported"], [])
        self.assertEqual(summary["skipped"], 3)

    def test_sweep_fix_and_cover(self):
        self.make_phone_files()
        self.run_import()
        self.run_import("--only", "img-0042", "--sweep", "360")
        _, items = self.manifest()
        kitchen = items["img-0042"]
        self.assertEqual(kitchen["sweepSource"], "manual")
        self.assertEqual(kitchen["panoData"]["fullWidth"], kitchen["width"])
        self.assertEqual(kitchen["takenAt"], "2026-12-06T16:20:05")

        # Originals are git-ignored: the fix must work without them.
        shutil.rmtree(self.raw)
        self.run_import("--only", "img-0042", "--sweep", "300")
        _, items = self.manifest()
        self.assertEqual(items["img-0042"]["sweepDeg"], 300)

        summary = self.run_import("--cover", "living-room")
        self.assertEqual(summary["cover"]["from"], "living-room")
        with Image.open(self.out / "og.jpg") as cover:
            self.assertEqual(cover.size, (1200, 630))

    def test_huge_panorama_is_capped_for_phones(self):
        Image.new("RGB", (12000, 2000), (10, 10, 10)).save(self.raw / "big.jpg")
        self.run_import()
        _, items = self.manifest()
        self.assertLessEqual(items["big"]["panoData"]["fullWidth"], 5760)

    def test_broken_file_is_reported_not_fatal(self):
        (self.raw / "broken.jpg").write_bytes(b"not really a jpeg")
        Image.new("RGB", (800, 600)).save(self.raw / "ok.jpg")
        summary = self.run_import()
        self.assertEqual(summary["imported"], ["ok"])
        self.assertEqual(summary["errors"][0]["original"], "broken.jpg")
        data, _ = self.manifest()
        self.assertEqual(len(data["errors"]), 1)

    @unittest.skipUnless(HAS_FFMPEG, "needs ffmpeg")
    def test_video_becomes_a_clean_clip(self):
        video = self.raw / "tap.mov"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y",
             "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=30:duration=2",
             "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
             "-shortest", "-c:v", "libx264", "-preset", "ultrafast",
             "-c:a", "aac",
             "-metadata", "creation_time=2026-12-06T13:30:00.000000Z",
             "-metadata", "location=-01.2921+036.8219/", str(video)],
            check=True,
        )
        summary = self.run_import()
        self.assertEqual(summary["imported"], ["tap"])
        _, items = self.manifest()
        clip = items["tap"]
        self.assertEqual(clip["kind"], "clip")
        self.assertEqual((clip["width"], clip["height"]), (1280, 720))
        # Stored in UTC; shown in Nairobi time (UTC+3).
        self.assertEqual(clip["takenAt"], "2026-12-06T16:30:00")
        self.assertAlmostEqual(clip["durationS"], 2.0, delta=0.2)
        self.assertTrue((self.out / "tap.poster.jpg").exists())
        tags = import_media.probe(self.out / "tap.mp4")["format"].get("tags", {})
        self.assertNotIn("location", {k.lower() for k in tags})
        self.assertNotIn("creation_time", {k.lower() for k in tags})


if __name__ == "__main__":
    unittest.main()
