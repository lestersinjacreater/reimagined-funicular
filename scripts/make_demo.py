#!/usr/bin/env python3
"""Builds the demo tour from a floor plan.

Instead of painting doors at made-up angles, this ray-casts each
"phone panorama" from the spot you'd stand in, using the plan below.
So walls, corners, doors and windows sit exactly where the geometry
says, landmarks agree, and the minimap matches the photos.

Writes:
  samples/demo/                 fake phone originals (with GPS, to
                                show the importer removing it)
  raw/demo/ -> public/tours/demo/ via scripts/import_media.py
  content/tours/demo.json       the tour itself

Run: npm run demo:media   (needs ffmpeg for the demo clip)
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

import import_media

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "samples" / "demo"
RAW = ROOT / "raw" / "demo"

W, H = 9000, 1950          # a typical phone panorama
PX_PER_DEG = W / 360       # 360 deg wide, so 78 deg tall
CAMERA = 1.5               # phone height, metres
CEILING = 2.7
NORTH = 20.0               # compass bearing of the top of the plan

ROOMS = {
    "living": dict(name="Living room", x=0.0, y=0.0, w=5.0, d=4.0,
                   wall=(216, 207, 192), floor=(139, 107, 74)),
    "kitchen": dict(name="Kitchen", x=5.0, y=0.0, w=3.0, d=2.6,
                    wall=(207, 216, 210), floor=(154, 160, 166)),
    "bedroom": dict(name="Bedroom", x=0.0, y=4.0, w=3.8, d=3.4,
                    wall=(215, 208, 224), floor=(139, 107, 74)),
}
DOORS = {
    "d-kitchen": dict(x=5.0, y=1.3, label="Kitchen door"),
    "d-bedroom": dict(x=1.2, y=4.0, label="Bedroom door"),
}
WINDOWS = [dict(x=2.5, y=0.0, half=0.8), dict(x=8.0, y=1.3, half=0.5),
           dict(x=1.9, y=7.4, half=0.7)]
WARDROBE = dict(x=3.8, y=5.5, half=0.9)
COUNTER = dict(x=6.6, y=0.0, half=1.0)
LAMP = dict(x=4.2, y=0.0, z=1.9)
TAP = dict(x=6.6, y=0.15, z=1.0)

# Where the phone stood, and which way the middle of each photo faces.
SPOTS = {
    "living": dict(x=2.6, y=2.2, heading=0.0),
    "kitchen": dict(x=6.4, y=1.5, heading=60.0),
    "bedroom": dict(x=1.8, y=5.6, heading=150.0),
}
DOOR_SIGNS = {
    "living": {"d-kitchen": "To kitchen", "d-bedroom": "To bedroom"},
    "kitchen": {"d-kitchen": "To living room"},
    "bedroom": {"d-bedroom": "To living room"},
}


# ---------------------------------------------------------------- geometry
# Same conventions as src/features/geometry/plan.ts.


def wrap(deg: float) -> float:
    m = deg % 360
    return m - 360 if m > 180 else m


def bearing(a: dict, b: dict) -> float:
    return wrap(math.degrees(math.atan2(b["x"] - a["x"], -(b["y"] - a["y"]))))


def yaw_to(spot: dict, p: dict) -> float:
    return round(wrap(bearing(spot, p) - spot["heading"]), 1)


def pitch_to(spot: dict, p: dict, z: float) -> float:
    dist = math.hypot(p["x"] - spot["x"], p["y"] - spot["y"])
    return round(math.degrees(math.atan2(z - CAMERA, dist)), 1)


def cast(spot: dict, room: dict, bearing_deg: float):
    """Where a ray from the spot hits the room's walls."""
    dx = math.sin(math.radians(bearing_deg))
    dy = -math.cos(math.radians(bearing_deg))
    hits = []
    if dx > 1e-9:
        hits.append(((room["x"] + room["w"] - spot["x"]) / dx, "e"))
    if dx < -1e-9:
        hits.append(((room["x"] - spot["x"]) / dx, "w"))
    if dy > 1e-9:
        hits.append(((room["y"] + room["d"] - spot["y"]) / dy, "s"))
    if dy < -1e-9:
        hits.append(((room["y"] - spot["y"]) / dy, "n"))
    t, wall = min(hits)
    return t, wall, spot["x"] + dx * t, spot["y"] + dy * t


def near(hx: float, hy: float, thing: dict) -> float | None:
    """Offset along the wall from a feature, or None if not on it."""
    if abs(hx - thing["x"]) < 0.02:
        offset = hy - thing["y"]
    elif abs(hy - thing["y"]) < 0.02:
        offset = hx - thing["x"]
    else:
        return None
    return offset if abs(offset) <= thing.get("half", 0.45) else None


# --------------------------------------------------------------- rendering


def font(size: int):
    return ImageFont.load_default(size=size)


def row(pitch: float) -> int:
    return round(H / 2 - pitch * PX_PER_DEG)


def shade(color, t: float, k: float = 1.0):
    f = max(0.55, 1 - 0.05 * t) * k
    return tuple(min(255, round(c * f)) for c in color)


def render_pano(spot_id: str) -> Image.Image:
    spot = SPOTS[spot_id]
    room = ROOMS[spot_id]
    img = Image.new("RGB", (W, H), (236, 236, 236))
    draw = ImageDraw.Draw(img)
    previous_wall = None
    for col in range(W):
        yaw = (col + 0.5) / PX_PER_DEG - 180
        t, wall, hx, hy = cast(spot, room, spot["heading"] + yaw)
        top = row(math.degrees(math.atan2(CEILING - CAMERA, t)))
        bottom = row(math.degrees(math.atan2(-CAMERA, t)))
        z_row = lambda z: row(math.degrees(math.atan2(z - CAMERA, t)))

        draw.line([(col, bottom), (col, H)], fill=shade(room["floor"], t))
        draw.line([(col, top), (col, bottom)], fill=shade(room["wall"], t))

        for door_id, door in DOORS.items():
            if near(hx, hy, door) is not None:
                draw.line([(col, z_row(2.05)), (col, bottom)], fill=(91, 58, 41))
        for win in WINDOWS:
            off = near(hx, hy, win)
            if off is not None:
                curtain = abs(off) > win["half"] * 0.62
                color = (194, 59, 59) if curtain else (158, 201, 232)
                draw.line([(col, z_row(2.2)), (col, z_row(0.9))], fill=color)
        off = near(hx, hy, WARDROBE)
        if off is not None:
            color = (138, 90, 53) if abs(off) % 0.6 > 0.02 else (90, 58, 34)
            draw.line([(col, z_row(2.2)), (col, bottom)], fill=color)
        off = near(hx, hy, COUNTER)
        if off is not None and spot_id == "kitchen":
            draw.line([(col, z_row(0.9)), (col, bottom)], fill=(107, 111, 120))
            draw.line([(col, z_row(0.92)), (col, z_row(0.9))], fill=(230, 230, 235))
        if previous_wall and wall != previous_wall:
            draw.line([(col, top), (col, bottom)], fill=(150, 140, 130), width=3)
        previous_wall = wall

    label = font(44)
    small = font(30)

    def at(p: dict, z: float):
        return round((yaw_to(spot, p) + 180) * PX_PER_DEG), row(pitch_to(spot, p, z))

    for door_id, text in DOOR_SIGNS[spot_id].items():
        x, y = at(DOORS[door_id], 2.35)
        draw.text((x, y), text, fill=(20, 20, 30), font=label, anchor="mm")
    if spot_id == "living":
        x, y = at(LAMP, LAMP["z"])
        draw.ellipse([x - 40, y - 40, x + 40, y + 40], fill=(255, 205, 90))
    if spot_id == "kitchen":
        x, y = at(TAP, TAP["z"])
        draw.rectangle([x - 10, y - 60, x + 10, y + 10], fill=(200, 205, 215))
        draw.rectangle([x - 10, y - 60, x + 50, y - 45], fill=(200, 205, 215))
    for yaw in range(-180, 180, 30):
        x = round((yaw + 180) * PX_PER_DEG)
        draw.line([(x, H - 70), (x, H - 40)], fill=(40, 40, 50), width=4)
        draw.text((x + 10, H - 55), f"yaw {yaw}", fill=(40, 40, 50), font=small, anchor="lm")
    return img


def render_photo(kind: str) -> Image.Image:
    img = Image.new("RGB", (1600, 1200), (216, 207, 192))
    d = ImageDraw.Draw(img)
    if kind in ("living-day", "living-evening"):
        evening = kind == "living-evening"
        if evening:
            img.paste((120, 100, 80), (0, 0, 1600, 1200))
        d.rectangle([400, 180, 1200, 760], fill=(24, 32, 64) if evening else (158, 201, 232))
        d.rectangle([330, 160, 470, 820], fill=(194, 59, 59))
        d.rectangle([1130, 160, 1270, 820], fill=(194, 59, 59))
        d.rectangle([0, 900, 1600, 1200], fill=(139, 107, 74))
        d.rounded_rectangle([250, 760, 1350, 1000], 40, fill=(70, 80, 110))
        if evening:
            d.ellipse([1340, 240, 1520, 420], fill=(255, 205, 90))
            for r, a in ((420, 40), (300, 70)):
                glow = Image.new("RGB", img.size, (255, 190, 90))
                mask = Image.new("L", img.size, 0)
                ImageDraw.Draw(mask).ellipse([1430 - r, 330 - r, 1430 + r, 330 + r], fill=a)
                img.paste(glow, (0, 0), mask)
        else:
            d.ellipse([1340, 240, 1520, 420], fill=(225, 215, 190))
        title = "Evening, lamp on" if evening else "Daytime"
    elif kind == "finishes":
        for y in range(0, 1200, 150):
            for x in range(0, 1600, 150):
                d.rectangle([x + 6, y + 6, x + 144, y + 144], fill=(230, 228, 222))
        d.rectangle([0, 760, 1600, 1200], fill=(107, 111, 120))
        title = "Kitchen finishes"
    else:
        img.paste((90, 58, 34), (0, 0, 1600, 1200))
        for x in (60, 820):
            d.rectangle([x, 60, x + 720, 1140], fill=(150, 104, 66))
        d.line([(100, 260), (740, 260)], fill=(200, 200, 205), width=14)
        for y in (620, 820, 1020):
            d.rectangle([860, y, 1500, y + 18], fill=(222, 200, 170))
        title = "Wardrobe inside"
    d.text((40, 40), title, fill=(255, 255, 255), font=font(56))
    return img


def phone_exif(when: str) -> Image.Exif:
    exif = Image.Exif()
    exif[0x0132] = when
    exif.get_ifd(0x8769)[0x9003] = when
    exif[0x8825] = {1: "S", 2: (1.0, 17.0, 30.0), 3: "E", 4: (36.0, 47.0, 0.0)}
    return exif


def gpano(heading: float) -> bytes:
    top = (W // 2 - H) // 2
    return (
        '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF '
        'xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
        '<rdf:Description xmlns:GPano="http://ns.google.com/photos/1.0/panorama/" '
        f'GPano:FullPanoWidthPixels="{W}" GPano:FullPanoHeightPixels="{W // 2}" '
        f'GPano:CroppedAreaImageWidthPixels="{W}" '
        f'GPano:CroppedAreaImageHeightPixels="{H}" '
        f'GPano:CroppedAreaLeftPixels="0" GPano:CroppedAreaTopPixels="{top}" '
        f'GPano:PoseHeadingDegrees="{heading % 360:.1f}"/>'
        "</rdf:RDF></x:xmpmeta>"
    ).encode()


def write_samples() -> None:
    SAMPLES.mkdir(parents=True, exist_ok=True)
    times = {"living": "14:02:10", "kitchen": "14:11:40", "bedroom": "14:20:05"}
    for spot_id, spot in SPOTS.items():
        pano = render_pano(spot_id)
        extra = {}
        # Two phones that record panorama data, one that doesn't.
        if spot_id != "bedroom":
            extra["xmp"] = gpano(spot["heading"] + NORTH)
        pano.save(SAMPLES / f"{spot_id}.jpg", quality=88,
                  exif=phone_exif(f"2026:12:05 {times[spot_id]}"), **extra)
    photo_times = {"living-day": "14:05:00", "living-evening": "19:40:30",
                   "finishes": "14:13:20", "wardrobe": "14:22:45"}
    for name, when in photo_times.items():
        render_photo(name).save(SAMPLES / f"{name}.jpg", quality=88,
                                exif=phone_exif(f"2026:12:05 {when}"))
    if shutil.which("ffmpeg"):
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y",
             "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=4",
             "-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.2:duration=4",
             "-shortest", "-vf",
             "drawtext=text='Tap running (demo clip)':fontsize=56"
             ":fontcolor=white:box=1:boxcolor=black@0.5:x=40:y=40",
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "30",
             "-c:a", "aac", "-b:a", "64k",
             "-metadata", "creation_time=2026-12-05T11:15:00.000000Z",
             "-metadata", "location=-01.2921+036.7820/",
             str(SAMPLES / "tap.mp4")],
            check=True,
        )


# ------------------------------------------------------------------- tour


def landmark(spot: dict, lid: str, label: str, p: dict, z: float = 1.5) -> dict:
    return {"id": lid, "label": label, "x": p["x"], "y": p["y"],
            "yaw": yaw_to(spot, p), "pitch": pitch_to(spot, p, z)}


def spot_hotspot(spot: dict, p: dict, z: float, **fields) -> dict:
    return {**fields, "yaw": yaw_to(spot, p), "pitch": pitch_to(spot, p, z)}


def tour_doc() -> dict:
    living, kitchen, bedroom = SPOTS["living"], SPOTS["kitchen"], SPOTS["bedroom"]
    rooms = [
        {"id": rid, "name": r["name"], "x": r["x"], "y": r["y"],
         "w": r["w"], "d": r["d"], "ceilingM": CEILING}
        for rid, r in ROOMS.items()
    ]
    total = sum(r["w"] * r["d"] for r in ROOMS.values())
    corner = lambda x, y: {"x": x, "y": y}
    return {
        "version": 1,
        "slug": "demo",
        "published": True,
        "title": "1-bed apartment, Kilimani (demo)",
        "area": "Kilimani, Nairobi",
        "summary": "A demo tour built from synthetic phone panoramas.",
        "priceKes": 9_800_000,
        "agentName": "Demo Agent",
        "whatsapp": "",
        "northDeg": NORTH,
        "plan": {
            "rooms": rooms,
            "doors": [{"id": k, "label": v["label"], "x": v["x"], "y": v["y"]}
                      for k, v in DOORS.items()],
        },
        "spots": [
            {
                "id": "living", "name": "Living room", "pano": "living",
                "caption": "Big window, and room for a dining table.",
                "x": living["x"], "y": living["y"], "cameraM": CAMERA,
                "startYaw": 0,
                "landmarks": [
                    landmark(living, "lm-1", "Kitchen door", DOORS["d-kitchen"]),
                    landmark(living, "lm-2", "Bedroom door", DOORS["d-bedroom"]),
                    landmark(living, "lm-3", "Window", WINDOWS[0]),
                ],
                "hotspots": [
                    spot_hotspot(living, LAMP, LAMP["z"], id="evening", kind="swap",
                                 label="Lights on", source="photographed",
                                 before="living-day", after="living-evening",
                                 beforeLabel="Daytime", afterLabel="Evening",
                                 caption="Same spot, afternoon and evening."),
                    spot_hotspot(living, corner(0.0, 2.0), 1.5, id="size",
                                 kind="info", label="Room size", source="measured",
                                 title="Living room",
                                 lines=["5.0 m x 4.0 m (20 m2)", "Ceiling 2.7 m"]),
                ],
            },
            {
                "id": "kitchen", "name": "Kitchen", "pano": "kitchen",
                "caption": "Galley kitchen with a window over the counter.",
                "x": kitchen["x"], "y": kitchen["y"], "cameraM": CAMERA,
                "startYaw": round(yaw_to(kitchen, TAP)),
                "landmarks": [
                    landmark(kitchen, "lm-1", "Kitchen door", DOORS["d-kitchen"]),
                    landmark(kitchen, "lm-2", "Window", WINDOWS[1]),
                    landmark(kitchen, "lm-3", "Corner", corner(8.0, 2.6), 0.0),
                ],
                "hotspots": [
                    spot_hotspot(kitchen, TAP, 1.05, id="tap", kind="clip",
                                 label="Run the tap", source="photographed",
                                 media="tap", caption="Water pressure, filmed on site."),
                    spot_hotspot(kitchen, corner(5.9, 0.0), 0.95, id="finishes",
                                 kind="photo", label="Finishes", source="photographed",
                                 media="finishes", caption="Tiles and counter up close."),
                    spot_hotspot(kitchen, WINDOWS[1], 1.6, id="water", kind="info",
                                 label="Water", source="agent", title="Water supply",
                                 lines=["5,000 L tank", "Borehole backup"]),
                ],
            },
            {
                "id": "bedroom", "name": "Bedroom", "pano": "bedroom",
                "caption": "Fits a queen bed, with a built-in wardrobe.",
                "x": bedroom["x"], "y": bedroom["y"], "cameraM": CAMERA,
                "startYaw": round(yaw_to(bedroom, WARDROBE)),
                "landmarks": [
                    landmark(bedroom, "lm-1", "Bedroom door", DOORS["d-bedroom"]),
                    landmark(bedroom, "lm-2", "Window", WINDOWS[2]),
                    landmark(bedroom, "lm-3", "Corner", corner(3.8, 7.4), 0.0),
                ],
                "hotspots": [
                    spot_hotspot(bedroom, WARDROBE, 1.2, id="wardrobe", kind="photo",
                                 label="Wardrobe", source="photographed",
                                 media="wardrobe", caption="Hanging space and shelves."),
                    spot_hotspot(bedroom, corner(0.0, 6.2), 1.5, id="size",
                                 kind="info", label="Room size", source="measured",
                                 title="Bedroom",
                                 lines=["3.8 m x 3.4 m (12.9 m2)", "Ceiling 2.7 m"]),
                ],
            },
        ],
        "connections": [
            {"a": "living", "b": "kitchen", "via": "d-kitchen"},
            {"a": "living", "b": "bedroom", "via": "d-bedroom"},
        ],
        "story": ["living", "kitchen", "bedroom"],
        "facts": [
            {"label": "Bedrooms", "value": "1", "source": "agent"},
            {"label": "Floor area", "value": f"{total:.1f} m2 (3 rooms)",
             "source": "measured"},
            {"label": "Service charge", "value": "KES 6,000 / month",
             "source": "agent"},
            {"label": "Water", "value": "5,000 L tank + borehole",
             "source": "agent"},
            {"label": "Parking", "value": "1 slot", "source": "agent"},
        ],
    }


def main() -> None:
    write_samples()
    shutil.rmtree(RAW, ignore_errors=True)
    shutil.copytree(SAMPLES, RAW)
    shutil.rmtree(ROOT / "public" / "tours" / "demo", ignore_errors=True)
    (ROOT / "content" / "tours" / "demo.media.json").unlink(missing_ok=True)
    import_media.main(["demo", "--force"])
    # The bedroom phone didn't record its sweep; it was a full turn.
    import_media.main(["demo", "--only", "bedroom", "--sweep", "360"])
    import_media.main(["demo", "--cover", "living-day"])
    path = ROOT / "content" / "tours" / "demo.json"
    path.write_text(json.dumps(tour_doc(), indent=2) + "\n")
    print(f"Wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
