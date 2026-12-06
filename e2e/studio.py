"""The whole Studio, end to end, against a production server.

Run (see e2e/run.sh for the full setup):
  BASE=http://localhost:3000 STUDIO_PASSWORD=... DATABASE_URL=... \
    python3 e2e/studio.py

Sign-in lock, chunked uploads (17 MB pano), HEIC, a clip with GPS,
floor plan, landmarks, sweep fix, clip detail, Preview, one-click
publish, embed code, public pages at phone size, media caching and
ranges, GPS stripped, embed views tagged by site, sign out.
Needs psql for the database checks (E2E_DB, default DATABASE_URL).
"""

from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

from common import DESKTOP, PHONE, Checks, env, launch, wait_viewer
from files import CLIP_LOCATION_BITS, CLIP_TAKEN_LOCAL, make_upload_files

BASE = env("BASE", "http://localhost:3000").rstrip("/")
PASSWORD = env("STUDIO_PASSWORD")
DB = os.environ.get("E2E_DB") or env("DATABASE_URL")
AGENT_PORT = 4100
# A new tour each run, so the test can repeat on the same database.
TITLE = f"Online test {int(time.time())}"
SLUG = re.sub(r"[^a-z0-9]+", "-", TITLE.lower()).strip("-")  # like NewTourForm

c = Checks("studio")


def wrap(d: float) -> float:
    m = d % 360
    return m - 360 if m > 180 else m


def bearing(a, b) -> float:
    return wrap(math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1]))))


def yaw_true(spot, target, heading) -> float:
    """Where a plan point shows up in a pano taken at spot."""
    return wrap(bearing(spot, target) - heading)


def sql(query: str) -> str:
    out = subprocess.run(["psql", DB, "-Atc", query], capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError(out.stderr)
    return out.stdout.strip()


def plan_click(page, x, y):
    px, py = page.evaluate(
        """([x, y]) => {
            const svg = document.querySelector('[data-testid=plan]');
            const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
            return [p.x, p.y];
        }""",
        [x, y],
    )
    page.mouse.click(px, py)
    time.sleep(0.3)


def pano_click_at(page, yaw):
    page.evaluate("([y]) => window.__studioViewer.rotate({ yaw: y * Math.PI / 180, pitch: 0 })", [yaw])
    time.sleep(0.6)
    pt = page.evaluate(
        "([y]) => window.__studioViewer.dataHelper.sphericalCoordsToViewerCoords({ yaw: y * Math.PI / 180, pitch: 0 })",
        [yaw],
    )
    box = page.locator(".studio-pano").bounding_box()
    page.mouse.click(box["x"] + 1 + pt["x"], box["y"] + 1 + pt["y"])
    time.sleep(0.4)


def wait_saved(page):
    page.wait_for_function(
        "() => document.querySelector('[data-testid=save-state]')?.textContent === 'All changes saved'",
        timeout=30000,
    )


# The wrong-password attempt answers 401 on purpose, and the pretend
# agent site has no favicon.
EXPECTED = ("401 (Unauthorized)", "favicon.ico")

uploads = make_upload_files()
with sync_playwright() as p:
    browser = launch(p)
    ctx = browser.new_context(**DESKTOP)
    anon = browser.new_context()  # a visitor who isn't signed in
    page = ctx.new_page()
    agent_site = None
    try:
        c.watch(page, ignore=EXPECTED)
        page.on("dialog", lambda d: d.accept())

        # ---- locked until signed in
        r = page.request.get(f"{BASE}/api/studio/tours")
        c.check(r.status == 401, f"Studio API is locked ({r.status})")
        r = page.request.get(f"{BASE}/studio")
        c.check(r.headers.get("x-frame-options") == "DENY", "Studio can't be framed by other sites")
        page.goto(f"{BASE}/studio", wait_until="networkidle")
        c.check(page.locator("input[name=password]").count() == 1, "Studio asks for the password")
        page.locator("input[name=password]").fill("wrong-password")
        page.get_by_role("button", name="Sign in").click()
        page.wait_for_selector(".notice--error", timeout=15000)
        c.check("Wrong password" in page.locator(".notice--error").inner_text(), "wrong password is refused")
        page.locator("input[name=password]").fill(PASSWORD)
        page.get_by_role("button", name="Sign in").click()
        page.wait_for_selector("input[name=title]", timeout=20000)
        c.check(page.locator(".tour-tile").count() >= 1, "signed in: the demo is listed")

        # ---- new tour + uploads
        page.locator("input[name=title]").fill(TITLE)
        page.get_by_role("button", name="Create tour").click()
        page.wait_for_url(f"{BASE}/studio/{SLUG}", timeout=30000)
        chunk_puts = []
        page.on("request", lambda req: chunk_puts.append(req.url)
                if req.method == "PUT" and "/api/studio/uploads/" in req.url else None)
        names = ["kitchen.jpg", "bedroom.jpg", "living-day.jpg", "IMG_7781.HEIC",
                 "clip-gps.mov", "big-pano.jpg", "notes.txt"]
        page.locator("input[type=file][name=files]").set_input_files([str(uploads / n) for n in names])
        page.wait_for_function(
            "() => { const jobs = [...document.querySelectorAll('.job')];"
            " return jobs.length === 6 && jobs.every(j => j.classList.contains('job--done')"
            " || j.classList.contains('job--failed')); }",
            timeout=420000,
        )
        states = page.locator(".job").evaluate_all("els => els.map(e => e.className + ' :: ' + e.textContent)")
        failed = [s for s in states if "job--failed" in s]
        c.check(not failed, f"all 6 uploads processed {failed}")
        c.check("notes.txt" in page.locator(".notice--error").inner_text(), "non-media file skipped with a note")
        c.check(len(chunk_puts) >= 6 + 5, f"big panorama went up in pieces ({len(chunk_puts)} piece uploads)")
        kinds = sorted(k.lower() for k in page.locator(".media-item .kind").all_inner_texts())
        c.check(kinds == ["clip", "pano", "pano", "pano", "photo", "photo"], f"media sorted by kind {kinds}")

        media = json.loads(sql(f"select media from tours where slug = '{SLUG}'"))
        items = {i["id"]: i for i in media["items"]}
        c.check(items["kitchen"]["sweepSource"] == "xmp" and items["bedroom"]["sweepSource"] == "estimate",
                "phone pano shape read from the file; bedroom estimated")
        c.check(items["clip-gps"]["takenAt"] == CLIP_TAKEN_LOCAL,
                f"clip time in Nairobi time ({items['clip-gps']['takenAt']})")
        c.check(bool(items["clip-gps"].get("poster")), "clip poster made in the browser")

        # ---- served files: cached for good, no GPS, video in ranges
        pano = page.request.get(BASE + items["kitchen"]["src"])
        c.check(pano.status == 200 and pano.headers.get("cache-control", "").startswith("private"),
                "draft photos load in the Studio, kept off Vercel's network")
        c.check(anon.request.get(BASE + items["kitchen"]["src"]).status == 404,
                "draft photos don't load for signed-out visitors")
        body = pano.body()
        c.check(b"Exif" not in body[:2000] and b"GPano" not in body, "served panorama has no EXIF/XMP")
        big = page.request.get(BASE + items["big-pano"]["src"])
        c.check(big.status == 200 and len(big.body()) <= 3_800_000,
                f"big panorama fits one response ({len(big.body())} bytes)")
        vid = page.request.get(BASE + items["clip-gps"]["src"], headers={"range": "bytes=0-"})
        c.check(vid.status == 206 and vid.headers.get("content-range", "").startswith("bytes 0-"),
                "clip streams with range requests")
        whole = page.request.get(BASE + items["clip-gps"]["src"]).body()
        c.check(not any(bit in whole for bit in CLIP_LOCATION_BITS), "served clip has no location")

        # ---- plan, spots, landmarks, sweep fix, detail
        page.get_by_role("tab", name="2. Floor plan").click()
        for i, (name, x, y, w, d) in enumerate([("Kitchen", 5, 0, 3, 2.6), ("Bedroom", 0, 4, 3.8, 3.4)]):
            page.get_by_role("button", name="Add room").click()
            page.locator(f"input[name=room-{i}-name]").fill(name)
            for key, val in (("x", x), ("y", y), ("w", w), ("d", d)):
                page.locator(f"input[name=room-{i}-{key}]").fill(str(val))
        page.get_by_role("button", name="Add a door on the plan").click()
        plan_click(page, 5.0, 1.3)
        page.get_by_role("button", name="Add a door on the plan").click()
        plan_click(page, 1.2, 4.0)

        page.get_by_role("tab", name="3. Spots").click()
        page.locator("select[name=add-spot]").select_option("kitchen")
        page.locator("input[name=spot-x]").fill("6.4")
        page.locator("input[name=spot-y]").fill("1.5")
        wait_viewer(page, ".studio-pano")
        for target in ((5.0, 1.3), (8.0, 1.3)):
            page.get_by_role("button", name="Pin landmark").click()
            plan_click(page, *target)
            pano_click_at(page, yaw_true((6.4, 1.5), target, 60))
        c.check(page.locator("[data-testid=accuracy] .quality").inner_text() == "Accurate",
                "kitchen landmarks agree")
        page.get_by_role("button", name="Add detail").click()
        pano_click_at(page, yaw_true((6.4, 1.5), (6.6, 0.15), 60))
        page.locator("select[name=kind]").select_option("clip")
        page.locator("select[name=media]").select_option("clip-gps")
        page.locator("input[name=label]").fill("Run the tap")
        page.get_by_role("button", name="Save detail").click()

        sweep = items["bedroom"]["sweepDeg"]
        page.locator("select[name=add-spot]").select_option("bedroom")
        page.locator("input[name=spot-x]").fill("1.8")
        page.locator("input[name=spot-y]").fill("5.6")
        wait_viewer(page, ".studio-pano")
        for target in ((1.2, 4.0), (1.9, 7.4), (3.8, 7.4)):
            page.get_by_role("button", name="Pin landmark").click()
            plan_click(page, *target)
            pano_click_at(page, yaw_true((1.8, 5.6), target, 150) * sweep / 360)
        c.check(page.locator("[data-testid=accuracy] .quality").inner_text() == "Doesn't add up",
                "stretched photo caught")
        page.get_by_role("button", name=re.compile(r"Fix sweep to 360")).click()
        page.wait_for_function(
            "() => document.querySelector('[data-testid=accuracy] .quality')?.textContent === 'Accurate'",
            timeout=120000,
        )
        c.check(True, "sweep fix runs on the server and the bedroom is accurate")
        page.locator("input[name=walk-kitchen]").check()
        page.get_by_role("button", name="Save", exact=True).click()
        wait_saved(page)

        # ---- Preview: unsaved-safe, records nothing
        before = sql(f"select count(*) from tour_events where tour = '{SLUG}'")
        page.get_by_role("tab", name="5. Preview").click()
        wait_viewer(page, "[data-testid=preview]")
        c.check(page.locator("[data-testid=preview] .minimap__spot").count() == 2, "Preview shows the tour and map")
        page.locator("[data-testid=preview] .spot--clip").click()
        page.wait_for_selector("[data-testid=preview] .clip__play", timeout=15000)
        box = page.locator("[data-testid=preview]").bounding_box()
        sheet = page.locator("[data-testid=preview] .sheet").bounding_box()
        c.check(sheet["y"] + sheet["height"] <= box["y"] + box["height"] + 2,
                "preview pop-ups stay inside the preview box")
        time.sleep(1)
        c.shot(page, "studio-preview")
        page.keyboard.press("Escape")
        time.sleep(1)
        c.check(sql(f"select count(*) from tour_events where tour = '{SLUG}'") == before,
                "previewing records no stats")

        # ---- publish in one click
        page.get_by_role("tab", name="6. Publish").click()
        c.check(page.locator("[data-testid=checks] .error").count() == 0, "checklist has no blocking errors")
        page.get_by_role("button", name="Publish", exact=True).click()
        wait_saved(page)
        c.check(page.locator(".badge--live").count() >= 1, "published with one click")
        code = page.locator("textarea.embed-code").input_value()
        c.check(f"{BASE}/embed/{SLUG}" in code and code.startswith("<iframe"), "embed code points at the embed page")
        public = anon.request.get(BASE + items["kitchen"]["src"])
        c.check(public.status == 200
                and public.headers.get("cache-control") == "public, max-age=31536000, s-maxage=3600, immutable"
                and public.headers.get("vercel-cdn-cache-control") == "max-age=3600",
                "published photos are public: phones keep them, shared caches only an hour")
        clip = anon.request.get(BASE + items["clip-gps"]["src"], headers={"range": "bytes=0-"})
        c.check(clip.status == 206 and clip.headers.get("cache-control", "").startswith("public"),
                "published clips stream for signed-out visitors")

        # ---- the published tour, on a phone
        phone = browser.new_context(**PHONE)
        pub = phone.new_page()
        c.watch(pub)
        pub.goto(f"{BASE}/t/{SLUG}", wait_until="networkidle")
        wait_viewer(pub)
        c.check(pub.locator(".minimap__spot").count() == 2, "published tour is live at /t/")
        c.shot(pub, "phone-published")

        # A pretend agent website on its own origin. (Chrome won't let
        # a public page frame localhost, so it's served locally too.)
        site = Path(tempfile.mkdtemp(prefix="agent-site-"))
        (site / "index.html").write_text(
            '<!doctype html><meta name="viewport" content="width=device-width">'
            f"<title>Agent</title><h1>Listing</h1>{code}"
        )
        agent_site = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(AGENT_PORT), "-d", str(site)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        time.sleep(1.5)
        host = phone.new_page()
        c.watch(host, ignore=EXPECTED)
        host.goto(f"http://127.0.0.1:{AGENT_PORT}/")
        frame = host.frame_locator("iframe")
        frame.locator(".psv-canvas").wait_for(timeout=60000)
        time.sleep(2)
        c.check(frame.locator(".facts").count() == 0 and frame.locator(".cta").count() == 0,
                "embed has no price or WhatsApp")
        c.check(frame.locator(".story__title").inner_text() == "Kitchen", "embed shows the tour inside the agent's page")
        c.shot(host, "phone-agent-site")
        host.close()
        time.sleep(2)
        srcs = sql(f"select distinct src from tour_events where tour = '{SLUG}'")
        c.check("embed:127.0.0.1" in srcs.split("\n"), f"embed views are tagged with the agent site ({srcs})")

        # ---- the Numbers page, signed in
        page.goto(f"{BASE}/studio/stats", wait_until="networkidle")
        c.check(page.locator(".stats-tour h2", has_text=TITLE).count() == 1,
                "Numbers page shows the test tour when signed in")

        # ---- unpublish: the photos stop loading for the public (#9)
        page.goto(f"{BASE}/studio/{SLUG}", wait_until="networkidle")
        page.get_by_role("tab", name="6. Publish").click()
        page.get_by_role("button", name="Unpublish", exact=True).click()
        wait_saved(page)
        gone = anon.request.get(BASE + items["kitchen"]["src"])
        c.check(gone.status == 404 and gone.headers.get("cache-control") == "no-store"
                and anon.request.get(BASE + items["clip-gps"]["src"]).status == 404,
                "unpublished tour's photos and clips stop loading for the public (never cached)")
        c.check(anon.request.get(f"{BASE}/t/{SLUG}").status == 404, "unpublished tour's page is gone")
        c.check(page.request.get(BASE + items["kitchen"]["src"]).status == 200,
                "the Studio still loads them")
        page.get_by_role("button", name="Publish", exact=True).click()
        wait_saved(page)
        c.check(anon.request.get(BASE + items["kitchen"]["src"]).status == 200,
                "republishing brings them back at once")

        # ---- sign out
        page.get_by_role("button", name="Sign out").click()
        page.wait_for_selector("input[name=password]", timeout=15000)
        c.check(True, "signing out locks the Studio")
        # Signed out, the Studio pages must not carry Studio data in
        # their source either, not just hide it behind the login (#5).
        for path, markers in (("/studio", ("tour-tile", TITLE)),
                              (f"/studio/{SLUG}", ("northDeg", "landmarks", "clip-gps", TITLE)),
                              ("/studio/stats", ("bars__label", TITLE))):
            r = page.request.get(f"{BASE}{path}")
            body = r.text()
            leaked = [m for m in markers if m in body]
            locked = r.status == 200 and 'name="password"' in body
            c.check(locked and not leaked,
                    f"{path.replace(SLUG, '<tour>')} shows only the sign-in when signed out"
                    + (f" (found {leaked})" if leaked else "")
                    + ("" if locked else f" (HTTP {r.status}, no sign-in form)"))
    except Exception:
        c.crashed(page)
    finally:
        if agent_site:
            agent_site.terminate()
    browser.close()

sys.exit(c.finish())
