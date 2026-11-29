#!/usr/bin/env python3
"""Draw the home-screen icons. Requires Pillow. Run once and commit the PNGs."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
BARS = ["#e2b15a", "#e07a8a", "#5eb8b0", "#7aa2e3", "#e0914a"]
HEIGHTS = [0.46, 0.72, 0.98, 0.64, 0.82]


def draw(size: int) -> Image.Image:
    image = Image.new("RGB", (size, size), "#0c0d11")
    draw = ImageDraw.Draw(image)
    pad = int(size * 0.2)
    gap = int(size * 0.035)
    usable = size - pad * 2
    bar_w = (usable - gap * (len(BARS) - 1)) // len(BARS)
    bottom = size - pad
    radius = max(4, bar_w // 3)
    for index, (color, height) in enumerate(zip(BARS, HEIGHTS)):
        left = pad + index * (bar_w + gap)
        top = bottom - int(usable * height)
        draw.rounded_rectangle(
            (left, top, left + bar_w, bottom),
            radius=radius,
            fill=color,
        )
    return image


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192).save(OUT / "icon-192.png", optimize=True)
    draw(512).save(OUT / "icon-512.png", optimize=True)
    draw(180).save(OUT / "apple-touch-icon.png", optimize=True)
    print(f"Wrote icons in {OUT}")


if __name__ == "__main__":
    main()
