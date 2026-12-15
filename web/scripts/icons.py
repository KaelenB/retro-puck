# /// script
# requires-python = ">=3.12"
# dependencies = ["resvg-py==0.5.0", "pillow==13.0.0"]
# ///
"""Regenerate the raster app icons from web/public/favicon.svg.

Run from the repo root: `uv run web/scripts/icons.py`. Writes into web/public/:

- favicon.ico: 16, 32 and 48 px, for browsers that skip the SVG.
- apple-touch-icon.png (180 px), icon-192.png and icon-512.png: the card on a full-bleed ink
  band. The card sits inside the central 80 % circle, so icon-512.png is also the maskable icon.

The light-scheme shadow is ink; on the dark band it uses the dark-scheme gold, like favicon.svg
does under prefers-color-scheme: dark.
"""

import io
import re
from pathlib import Path

import resvg_py
from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
BAND = "#1c2541"  # --rp-band
GOLD = "#f0bb48"  # dark-scheme --rp-gold
# Card plus shadow spans x 2..30, y 0..30 in the 32-unit favicon; centre it on the band and
# keep its corners inside the maskable safe circle (radius 40 % of the icon).
SCALE = 9.6


def render(svg: str, size: int) -> Image.Image:
    png = bytes(resvg_py.svg_to_bytes(svg_string=svg, width=size, height=size))
    return Image.open(io.BytesIO(png)).convert("RGBA")


def app_icon_svg(favicon: str) -> str:
    """The favicon's shapes, gold shadow, centred on a full-bleed band square (512 units)."""
    body = re.search(r"</style>(.*)</svg>", favicon, re.DOTALL)
    if body is None:
        raise SystemExit("favicon.svg must have a <style> block followed by its shapes")
    shapes = body.group(1).replace('class="shadow"', f'fill="{GOLD}"')
    dx, dy = 256 - 16 * SCALE, 256 - 15 * SCALE
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">'
        f'<rect width="512" height="512" fill="{BAND}"/>'
        f'<g transform="translate({dx} {dy}) scale({SCALE})">{shapes}</g></svg>'
    )


def main() -> None:
    favicon = (PUBLIC / "favicon.svg").read_text()
    # resvg ignores the dark media query, so the ICO keeps the ink shadow.
    sizes = (16, 32, 48)
    frames = [render(favicon, s) for s in sizes]
    frames[-1].save(
        PUBLIC / "favicon.ico", sizes=[(s, s) for s in sizes], append_images=frames[:-1]
    )

    app = app_icon_svg(favicon)
    for name, size in (
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ):
        render(app, size).convert("RGB").save(PUBLIC / name)
        print(f"wrote {name}")
    print("wrote favicon.ico")


if __name__ == "__main__":
    main()
