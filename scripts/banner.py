"""Packs the frames of scripts/banner.mjs and draws the README's buttons. Run that one."""
import io
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent.parent
IN, OUT = ROOT / "target" / "banner", ROOT / "docs" / "images"
W, H = int(sys.argv[1]), int(sys.argv[2])

for language in ("en", "tr"):
    raw, size = (IN / f"{language}.rgba").read_bytes(), W * H * 4
    frames = [Image.frombytes("RGBA", (W, H), raw[i : i + size]).convert("RGB").resize((W * 4, H * 4), Image.Resampling.NEAREST)
              for i in range(0, len(raw), size)]
    suffix = ".tr" if language == "tr" else ""
    # Two steps of the room's clock per frame: half the size, still lively.
    frames[0].save(OUT / f"banner{suffix}.webp", save_all=True, append_images=frames[2::2], duration=160, loop=0, lossless=True, quality=80, method=4)
    frames[-20].save(OUT / f"banner{suffix}.still.webp", lossless=True)

font = TTFont(ROOT / "site" / "pixel.woff2")
font.flavor = None
plain = io.BytesIO()
font.save(plain)


def button(text, name, face, top, foot, ink):
    plain.seek(0)
    letters = ImageFont.truetype(plain, 24)
    wide = round(letters.getlength(text))
    w, h = (wide + 66 + 2) // 3 * 3, 63
    picture = Image.new("RGBA", (w, h))
    draw = ImageDraw.Draw(picture)
    draw.fontmode = "1"
    draw.rectangle((3, 0, w - 4, h - 1), fill=face)
    draw.rectangle((0, 3, w - 1, h - 4), fill=face)
    draw.rectangle((3, 0, w - 4, 2), fill=top)
    draw.rectangle((3, h - 9, w - 4, h - 1), fill=foot)
    draw.rectangle((0, h - 9, w - 1, h - 4), fill=foot)
    draw.text(((w - wide) // 2 // 3 * 3, 39), text, font=letters, fill=ink, anchor="ls")
    picture.resize((w * 2, h * 2), Image.Resampling.NEAREST).save(OUT / f"{name}.png", optimize=True)


for suffix, setup, portable in (("", "DOWNLOAD SETUP", "PORTABLE"), (".tr", "KURULUMU İNDİR", "TAŞINABİLİR")):
    button(setup, f"get-setup{suffix}", "#53fc18", "#c4ff9e", "#175208", "#0a2203")
    button(portable, f"get-portable{suffix}", "#25303a", "#47535c", "#05080b", "#f2f6f0")
for f in sorted(OUT.glob("*")):
    print(f.name, f.stat().st_size // 1024, "KB")
