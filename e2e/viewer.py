"""The public tour at phone size, the way a buyer meets it.

Run against a production server (see e2e/run.sh):
  BASE=http://localhost:3000 python3 e2e/viewer.py

Checks the demo tour and its embed: guided story, minimap, every kind
of detail, walking through a doorway arrow, link-preview tags, no
console errors, and how much the first load costs on mobile data.
"""

from __future__ import annotations

import math
import re
import sys
import time

from playwright.sync_api import sync_playwright

from common import PHONE, Checks, env, launch, wait_viewer

BASE = env("BASE", "http://localhost:3000").rstrip("/")

# Mobile data budgets for the demo's first load at phone size (bytes
# over the wire until the first room is on screen). Today: about
# 0.50 MB in all, 0.37 MB of it code. The demo's panoramas are tiny,
# so these mostly guard the code; real panoramas are capped by the
# media pipeline (src/features/media/process.ts). Raise a budget only
# on purpose, and say why in the PR.
FIRST_LOAD_BUDGET = 650_000
SCRIPT_BUDGET = 450_000

c = Checks("viewer")


def meta(html: str, key: str) -> str | None:
    found = re.search(rf'<meta (?:property|name)="{re.escape(key)}" content="([^"]*)"', html)
    return found.group(1) if found else None


def doorway_yaw(spot, heading, door) -> float:
    """Where a door appears in a pano: plan bearing minus heading."""
    bearing = math.degrees(math.atan2(door[0] - spot[0], -(door[1] - spot[1])))
    return (bearing - heading + 540) % 360 - 180


with sync_playwright() as p:
    browser = launch(p)
    phone = browser.new_context(**PHONE)
    page = phone.new_page()
    try:
        c.watch(page)
        requests = []
        page.on("requestfinished", lambda request: requests.append(request))
        page.goto(f"{BASE}/t/demo", wait_until="networkidle")
        wait_viewer(page)
        page.wait_for_load_state("networkidle")
        weight = scripts = 0
        for req in requests:
            sizes = req.sizes()
            size = sizes["responseBodySize"] + sizes["responseHeadersSize"]
            weight += size
            if req.resource_type == "script":
                scripts += size
        c.check(weight <= FIRST_LOAD_BUDGET,
                f"first load at phone size: {weight / 1000:.0f} kB (budget {FIRST_LOAD_BUDGET / 1000:.0f} kB)")
        c.check(scripts <= SCRIPT_BUDGET,
                f"code on first load: {scripts / 1000:.0f} kB (budget {SCRIPT_BUDGET / 1000:.0f} kB)")
        c.shot(page, "phone-tour")

        c.check(page.locator(".story__title").inner_text() == "Living room", "starts in the living room")
        c.check(page.locator(".minimap__spot").count() == 3, "minimap shows the 3 spots")
        c.check(page.locator(".story__spots .spot").count() == 2, "story lists the living room's 2 details")
        c.check(page.locator(".facts__price").inner_text() == "Details", "no price on the demo")
        c.check(page.locator(".cta").count() == 0, "no WhatsApp button without a number")

        # Day/evening swap
        page.locator(".spot--swap").click()
        page.wait_for_selector(".sheet__title", timeout=10000)
        c.check(page.locator(".sheet__title").inner_text() == "Lights on", "swap detail opens")
        page.locator(".pill-toggle").click()
        time.sleep(0.8)
        c.check(page.locator(".swap__after.is-on").count() == 1, "toggle shows the evening photo")
        c.shot(page, "phone-swap")
        page.keyboard.press("Escape")
        time.sleep(0.5)
        c.check(page.locator(".sheet").count() == 0, "Escape closes the detail")

        # Next room: the clip plays, the photo loads
        page.locator(".story__btn--next").click()
        page.wait_for_function("() => document.querySelector('.story__title')?.textContent === 'Kitchen'",
                               timeout=20000)
        wait_viewer(page)
        page.locator(".spot--clip").click()
        page.locator(".clip__play").click(timeout=10000)
        time.sleep(1.5)
        playing = page.evaluate("() => { const v = document.querySelector('.clip video');"
                                " return !!v && !v.paused && v.currentTime > 0; }")
        c.check(playing, "kitchen clip plays")
        c.shot(page, "phone-clip")
        page.locator(".sheet__close").click()
        time.sleep(0.5)
        page.locator(".spot--photo").click()
        page.wait_for_selector(".sheet__media img", timeout=10000)
        page.wait_for_function("() => { const i = document.querySelector('.sheet__media img');"
                               " return i && i.complete && i.naturalWidth > 0; }", timeout=15000)
        c.check(True, "detail photo loads")
        page.locator(".sheet__close").click()
        time.sleep(0.5)

        page.locator(".story__btn--next").click()
        page.wait_for_function("() => document.querySelector('.story__title')?.textContent === 'Bedroom'",
                               timeout=20000)
        c.check(page.locator(".story__btn--next").is_disabled(), "next is off in the last room")

        # Walking through a doorway arrow, the way buyers explore
        page.goto(f"{BASE}/t/demo?dev=1", wait_until="networkidle")
        wait_viewer(page)
        yaw = doorway_yaw((2.6, 2.2), 0, (5.0, 1.3))
        page.evaluate("([y]) => window.__tourViewer.rotate({ yaw: y * Math.PI / 180, pitch: 0 })", [yaw])
        time.sleep(1.2)
        arrow = page.locator(".psv-virtual-tour-link")
        c.check(arrow.count() >= 1, "kitchen doorway arrow shows when facing the door")
        arrow.first.click()
        page.wait_for_function("() => document.querySelector('.story__title')?.textContent === 'Kitchen'",
                               timeout=20000)
        c.check(True, "the arrow walks you into the kitchen")

        # Link previews (WhatsApp, Facebook): tags and a working image
        html = page.request.get(f"{BASE}/t/demo").text()
        og_image = meta(html, "og:image")
        c.check(bool(meta(html, "og:title")) and bool(meta(html, "og:description")), "link preview has title and text")
        c.check(meta(html, "twitter:card") == "summary_large_image", "large link-preview card")
        c.check(bool(og_image) and og_image.startswith("http"), f"preview image is a full URL ({og_image})")
        if og_image:
            # The image's host is the public domain; fetch it from here.
            local = re.sub(r"^https?://[^/]+", BASE, og_image)
            image = page.request.get(local)
            c.check(image.ok and image.headers.get("content-type", "").startswith("image/"),
                    "preview image loads")

        # The embed, as it sits on an agent's site
        embed = phone.new_page()
        c.watch(embed)
        response = embed.goto(f"{BASE}/embed/demo", wait_until="networkidle")
        wait_viewer(embed)
        c.check(embed.locator(".facts").count() == 0 and embed.locator(".cta").count() == 0,
                "embed has no price or WhatsApp")
        csp = response.headers.get("content-security-policy", "")
        c.check("frame-ancestors *" in csp, "embed may be framed by any site")
        c.shot(embed, "phone-embed")
    except Exception:
        c.crashed(page)
    browser.close()

sys.exit(c.finish())
