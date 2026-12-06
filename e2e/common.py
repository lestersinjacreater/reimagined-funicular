"""Shared helpers for the browser tests (Python Playwright).

Every test script collects checks instead of stopping at the first
failure, saves screenshots to e2e/screenshots/ (CI keeps them), and
exits 1 if anything failed or the browser logged an error.
"""

from __future__ import annotations

import os
import sys
import time
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(os.environ.get("E2E_SHOTS", ROOT / "e2e" / "screenshots"))

# Headless Chrome has no GPU: software WebGL for the 360 viewer.
GL_ARGS = [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
]

# A typical Android phone. 360 px wide is the "phone size" in our
# definition of done.
PHONE = dict(
    viewport={"width": 360, "height": 740},
    device_scale_factor=2,
    is_mobile=True,
    has_touch=True,
)
DESKTOP = dict(viewport={"width": 1440, "height": 1000})


def launch(p):
    """Google Chrome, because it plays the H.264 clips (Playwright's
    own Chromium can't). CHROME_PATH picks a specific binary."""
    path = os.environ.get("CHROME_PATH")
    if path:
        return p.chromium.launch(executable_path=path, args=GL_ARGS)
    try:
        return p.chromium.launch(channel="chrome", args=GL_ARGS)
    except Exception:
        for guess in ("/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"):
            if Path(guess).exists():
                return p.chromium.launch(executable_path=guess, args=GL_ARGS)
        return p.chromium.launch(args=GL_ARGS)


class Checks:
    """Collects pass/fail lines and browser errors for one script."""

    def __init__(self, name: str):
        self.name = name
        self.failures: list[str] = []
        self.errors: list[str] = []
        SHOTS.mkdir(parents=True, exist_ok=True)

    def check(self, ok: bool, label: str) -> bool:
        print(("[PASS] " if ok else "[FAIL] ") + label, flush=True)
        if not ok:
            self.failures.append(label)
        return ok

    def watch(self, page, ignore: tuple[str, ...] = ()) -> None:
        """Record console errors and uncaught exceptions on a page."""

        def on_console(msg):
            if msg.type != "error":
                return
            # For failed loads the text has the status and the location
            # has the URL, so match against both.
            text = f"{msg.text} [{(msg.location or {}).get('url', '')}]"
            if not any(i in text for i in ignore):
                self.errors.append(f"{page.url}: {text}")

        page.on("console", on_console)
        page.on("pageerror", lambda e: self.errors.append(f"{page.url}: {e}"))

    def shot(self, page, name: str) -> None:
        page.screenshot(path=str(SHOTS / f"{name}.png"))

    def crashed(self, page=None) -> None:
        """Call from an except block: records the error and a screenshot."""
        self.failures.append("test stopped: " + traceback.format_exc().strip().splitlines()[-1])
        traceback.print_exc()
        if page is not None:
            try:
                self.shot(page, f"{self.name}-crash")
            except Exception:
                pass

    def finish(self) -> int:
        real = [e for e in self.errors if "favicon" not in e]
        print("\nConsole errors:", real if real else "none")
        if real:
            self.failures.append(f"{len(real)} console error(s)")
        print(f"{self.name}: " + (f"{len(self.failures)} failure(s)" if self.failures else "ALL PASSED"))
        return 1 if self.failures else 0


def wait_viewer(page, scope: str = "", timeout: int = 60000) -> None:
    """Wait until the 360 viewer has drawn its first frame."""
    page.wait_for_selector(f"{scope} .psv-canvas".strip(), timeout=timeout)
    time.sleep(1.5)


def env(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    if value is None:
        sys.exit(f"Set {name} (see CLAUDE.md, Testing).")
    return value
