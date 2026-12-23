"""Draw the cover of each blog match-preview story: the weekly tipster report treatment (dark green, cricket balls, heavy italic type) with the teams as the headline.

Another article gives `coverLines` (three headline lines) instead. A story asks for its cover with `coverText: ["TEAM A", "TEAM B", "T20I"]` in its front matter and `cover: "/blog/covers/preview-<slug>.webp"`;
this script draws every cover that is missing. Pillow only (SIL OFL font and the background live in scripts/fonts).
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(__file__).resolve().parent / "fonts"
GREEN, WHITE = (36, 224, 130), (255, 255, 255)
W, H = 1672, 941


def font(px):
    f = ImageFont.truetype(str(FONTS / "InterVariable-Italic.ttf"), px)
    f.set_variation_by_axes([32, 900])
    return f


def fit(draw, text, max_w, start, floor=64):
    px = start
    while px > floor and draw.textlength(text, font=font(px)) > max_w:
        px -= 4
    return font(px)


def draw_cover(teams, label, out, headline=None):
    img = Image.open(FONTS / "cover-bg.webp").convert("RGB")
    d = ImageDraw.Draw(img)
    a, b = (t.upper() for t in teams)
    lines = [(f"{label} PREVIEW".strip(), GREEN, 190), (a, WHITE, 215), (f"V {b}", WHITE, 215)]
    if headline:  # an article that is not a match preview gives its own three lines
        lines = [(headline[0], GREEN, 190), (headline[1], WHITE, 215), (headline[2], WHITE, 215)]
    fonts = [fit(d, t, 1000, s) for t, _, s in lines]
    # the two team lines share one size so the headline reads as a block
    team_px = min(fonts[1].size, fonts[2].size)
    fonts[1] = fonts[2] = font(team_px)
    heights = [f.size * 0.74 for f in fonts]
    gap = 34
    total = sum(heights) + gap * 2
    y = (H - total) / 2 - 36
    for (t, color, _), f, h in zip(lines, fonts, heights):
        w = d.textlength(t, font=f)
        d.text(((W - w) / 2, y + h), t, font=f, fill=color, anchor="ls")
        y += h + gap
    f = font(46)
    w = d.textlength("fancy.cash", font=f)
    d.text(((W - w) / 2, H - 112), "fancy.cash", font=f, fill=GREEN)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, quality=88, method=6)


def main():
    made = 0
    for md in sorted((ROOT / "site/content/blog").glob("*.md")):
        head = md.read_text(encoding="utf-8").split("\n---", 1)[0]
        text, cover = re.search(r"^coverText: (.+)$", head, re.M), re.search(r'^cover: "(.+?)"', head, re.M)
        own = re.search(r"^coverLines: (.+)$", head, re.M)
        if not (text or own) or not cover:
            continue
        out = ROOT / "site/public" / cover.group(1).lstrip("/")
        if out.exists() and "--force" not in sys.argv:
            continue
        a, b, label = json.loads(text.group(1)) if text else ("", "", "")
        draw_cover([a, b], label, out, json.loads(own.group(1)) if own else None)
        made += 1
        print(f"cover: {out.relative_to(ROOT)}")
    print(f"{made} cover(s) drawn")


if __name__ == "__main__":
    main()
