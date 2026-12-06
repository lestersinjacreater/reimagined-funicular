"""Daily check of the LIVE site at phone size, the way a buyer meets it.

  LIVE_URL=https://reimagined-funicular-dun.vercel.app python3 e2e/live_check.py

Read-only: it never signs in or changes anything. Checks that the demo
tour and its embed load without console errors, that link previews
(WhatsApp, Facebook) have their tags and image, and that the Studio
lets nobody in without the password. Writes a short Markdown report
to LIVE_REPORT (if set) for the issue the workflow opens on failure.
"""

from __future__ import annotations

import os
import re
import sys
from datetime import datetime, timedelta, timezone

from playwright.sync_api import sync_playwright

from common import PHONE, Checks, env, launch, wait_viewer

LIVE = env("LIVE_URL", "https://reimagined-funicular-dun.vercel.app").rstrip("/")
TOUR = os.environ.get("LIVE_TOUR", "demo")

c = Checks("live")
lines: list[str] = []


def check(ok: bool, label: str) -> bool:
    lines.append(("- ✅ " if ok else "- ❌ ") + label)
    return c.check(ok, label)


def meta(html: str, key: str) -> str | None:
    found = re.search(rf'<meta (?:property|name)="{re.escape(key)}" content="([^"]*)"', html)
    return found.group(1) if found else None


def page_check(context, path: str, name: str, extra=None) -> None:
    """Open a page, wait for the 360 viewer, and look for errors."""
    page = context.new_page()
    errors_before = len(c.errors)
    try:
        c.watch(page)
        response = page.goto(f"{LIVE}{path}", wait_until="networkidle", timeout=60000)
        status = response.status if response else 0
        wait_viewer(page)
        new = c.errors[errors_before:]
        check(status == 200 and not new,
              f"{name} loads at phone size with no console errors"
              + (f" (HTTP {status})" if status != 200 else "")
              + (f": {new[0][:160]}" if new else ""))
        if extra:
            extra(page, response)
        c.shot(page, f"live-{name.split()[0].lower()}")
    except Exception as error:  # noqa: BLE001 - report, don't crash
        check(False, f"{name} didn't load: {str(error).splitlines()[0][:160]}")
        try:
            c.shot(page, f"live-{name.split()[0].lower()}-failed")
        except Exception:
            pass
    finally:
        page.close()
    # Errors are reported per page above, not again as a total.
    del c.errors[errors_before:]


def embed_extra(page, response) -> None:
    csp = response.headers.get("content-security-policy", "") if response else ""
    check("frame-ancestors *" in csp, "embed page may be shown inside agents' sites")
    check(page.locator(".facts").count() == 0 and page.locator(".cta").count() == 0,
          "embed shows the tour only (no price or WhatsApp)")


with sync_playwright() as p:
    browser = launch(p)
    phone = browser.new_context(**PHONE)
    request = phone.request

    page_check(phone, f"/t/{TOUR}", "Demo tour")
    page_check(phone, f"/embed/{TOUR}", "Embed page", embed_extra)

    # Link previews: what WhatsApp and Facebook read from the page.
    image = None
    try:
        html = request.get(f"{LIVE}/t/{TOUR}").text()
        image = meta(html, "og:image")
        check(all(meta(html, k) for k in ("og:title", "og:description", "og:image", "twitter:card")),
              "link-preview tags are there (title, description, image, card)")
    except Exception as error:  # noqa: BLE001
        check(False, f"link-preview tags couldn't be read: {str(error).splitlines()[0][:160]}")
    if image:
        try:
            got = request.get(image)
            check(got.ok and got.headers.get("content-type", "").startswith("image/"),
                  f"link-preview image loads ({image}, HTTP {got.status})")
        except Exception as error:  # noqa: BLE001
            check(False, f"link-preview image didn't load ({image}): {str(error).splitlines()[0][:120]}")

    # The Studio: nobody gets in without the password.
    try:
        api = request.get(f"{LIVE}/api/studio/tours")
        check(api.status in (401, 404), f"Studio data needs the password (HTTP {api.status})")
        studio = request.get(f"{LIVE}/studio")
        body = studio.text()
        locked = 'name="password"' in body or "The Studio is switched off" in body
        check(locked, "/studio shows the sign-in (or is switched off)")
        check(studio.headers.get("x-frame-options") == "DENY", "/studio can't be framed by other sites")
        # The pages must not carry Studio data in their source either
        # (the page data Next.js sends along), not just hide it.
        for path, markers in ((f"/studio", ("tour-tile",)),
                              (f"/studio/{TOUR}", ("northDeg", "landmarks")),
                              ("/studio/stats", ("bars__label",))):
            leaked = [m for m in markers if m in request.get(f"{LIVE}{path}").text()]
            check(not leaked, f"{path} sends no Studio data to signed-out visitors"
                  + (f" (found {', '.join(leaked)})" if leaked else ""))
        state = "sign-in page" if 'name="password"' in body else "switched off (no STUDIO_PASSWORD yet)"
        lines.append(f"\nStudio state: {state}.")
    except Exception as error:  # noqa: BLE001
        check(False, f"/studio couldn't be checked: {str(error).splitlines()[0][:160]}")

    browser.close()

code = c.finish()
report = os.environ.get("LIVE_REPORT")
if report:
    nairobi = datetime.now(timezone.utc) + timedelta(hours=3)
    head = "All good" if code == 0 else f"{len(c.failures)} problem(s)"
    with open(report, "w") as out:
        out.write(f"**Live check: {head}** on {LIVE}\n"
                  f"{nairobi:%a %d %b %Y, %H:%M} Nairobi time, phone size (360 px)\n\n")
        out.write("\n".join(lines) + "\n")
sys.exit(code)
