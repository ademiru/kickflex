"""Fits target/shots (scripts/shots.mjs) into the website and the README.

    python scripts/shots.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).parent.parent
SHOTS, SITE, DOCS = ROOT / "target" / "shots", ROOT / "site" / "shots", ROOT / "docs" / "images"
README = {"watch", "multiview", "streamer", "theater", "podcast"}

for png in sorted(SHOTS.glob("*.png")):
    name, language = png.stem.split(".")
    picture = Image.open(png).convert("RGB")
    # Large for sharp screens, small for phones and the theme switch's first paint.
    for width, suffix in ((2160, ""), (1080, ".s")):
        size = (width, round(picture.height * width / picture.width))
        picture.resize(size, Image.Resampling.LANCZOS).save(SITE / f"{name}.{language}{suffix}.webp", quality=80, method=6)
    if name in README:
        size = (1600, 1000)
        picture.resize(size, Image.Resampling.LANCZOS).save(DOCS / f"{name}{'.tr' if language == 'tr' else ''}.webp", quality=82, method=6)
print("site", sum(f.stat().st_size for f in SITE.iterdir()) // 1024, "KB; README", sum(f.stat().st_size for f in DOCS.iterdir()) // 1024, "KB")
