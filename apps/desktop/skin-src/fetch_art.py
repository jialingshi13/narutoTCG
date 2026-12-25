"""Rebuild every art asset the desktop app ships with.

Run from anywhere:  python apps/desktop/skin-src/fetch_art.py

What it does
------------
1. cards/   full-size official card PNGs (rugiacreation, 744-878px) -> 640px-wide WebP.
            The old 430x600 JPEGs are deleted.
2. skins/   the four card backs are re-rendered at one canonical 350x490 (5:7) frame.
            They cannot be cropped out of the product shots: in every one of them the
            face-up card covers the back's left fifth, truncating the white border and
            the swirl. So the printed design is reproduced instead - the body colours are
            sampled from the unoccluded part of each shot, the whirlpool is drawn, and the
            official logo is composited dead centre. All four therefore align exactly.
3. skins/   playmats are rebuilt as 1600x900 WebP.
4. brand/   official logo for the menu header.
5. promo/   official promo renders (the ones that still return 200) for the card gallery.

Only Pillow + OpenCV + numpy are required; both are already installed for skin-src.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SRC = Path(__file__).resolve().parent
PUBLIC = SRC.parent / "public"
CARDS_OUT = PUBLIC / "cards"
SKINS_OUT = PUBLIC / "skins"
BRAND_OUT = PUBLIC / "brand"
PROMO_OUT = PUBLIC / "promo"

CARD_BASE = "https://rugiacreation.com/naruto/cardlist"
OFFICIAL = "https://www.naruto-cardgame.com"

CARD_WIDTH = 640
CARD_QUALITY = 82
BACK_SIZE = (350, 490)          # 5:7, the same ratio as a card face
PLAYMAT_SIZE = (1600, 900)      # 16:9
PLAYMAT_QUALITY = 84

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) naruto-tcg-sim/1.0"}


# --------------------------------------------------------------------------- helpers


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=90) as resp:
        return resp.read()


def save_webp(im: Image.Image, path: Path, quality: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=quality, method=6)
    print(f"  {path.relative_to(PUBLIC)}  {im.width}x{im.height}  {path.stat().st_size // 1024} KB")


def cover_resize(im: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Scale to fill `size` then centre-crop the overflow."""
    tw, th = size
    scale = max(tw / im.width, th / im.height)
    resized = im.resize((max(tw, round(im.width * scale)), max(th, round(im.height * scale))), Image.LANCZOS)
    left = (resized.width - tw) // 2
    top = (resized.height - th) // 2
    return resized.crop((left, top, left + tw, top + th))


def blurred_backdrop(im: Image.Image, size: tuple[int, int], blur: int = 28) -> Image.Image:
    """16:9 canvas: blurred cover fill behind, whole artwork contained on top."""
    from PIL import ImageFilter

    tw, th = size
    backdrop = cover_resize(im, (tw // 4, th // 4)).filter(ImageFilter.GaussianBlur(blur // 4))
    backdrop = backdrop.resize(size, Image.BICUBIC)

    scale = min(tw / im.width, th / im.height)
    fg = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
    canvas = backdrop.convert("RGB")
    canvas.paste(fg, ((tw - fg.width) // 2, (th - fg.height) // 2), fg if fg.mode == "RGBA" else None)
    return canvas


def alpha_bbox(im: Image.Image) -> tuple[int, int, int, int]:
    alpha = np.array(im.convert("RGBA"))[:, :, 3]
    ys, xs = np.where(alpha > 200)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


# ----------------------------------------------------------------------- 1. card faces


def build_cards() -> None:
    cards_json = SRC.parents[2] / "packages" / "data" / "cards.json"
    data = json.loads(cards_json.read_text(encoding="utf-8"))
    ids = [c["id"] for c in data["cards"]]
    print(f"card faces: {len(ids)} cards")

    for card_id in ids:
        target = CARDS_OUT / f"{card_id}.webp"
        raw = fetch(f"{CARD_BASE}/{card_id}.png")
        tmp = SRC / f".{card_id}.png"
        tmp.write_bytes(raw)
        try:
            im = Image.open(tmp).convert("RGB")
            if im.width > CARD_WIDTH:
                im = im.resize((CARD_WIDTH, round(im.height * CARD_WIDTH / im.width)), Image.LANCZOS)
            save_webp(im, target, CARD_QUALITY)
        finally:
            tmp.unlink(missing_ok=True)
        (CARDS_OUT / f"{card_id}.jpg").unlink(missing_ok=True)


# ----------------------------------------------------------------------- 2. card backs

# Body colours sampled from the unoccluded upper-right of each product shot. The logo
# itself is taken from the official asset, so all four backs share one frame.
BACK_STYLES = {
    "back-leader.png": {"base": (214, 66, 78), "ring": (188, 44, 58), "logo": "white"},
    "back-character.png": {"base": (247, 247, 247), "ring": (225, 225, 225), "logo": "dark"},
    "back-chakra.png": {"base": (232, 143, 34), "ring": (207, 110, 20), "logo": "white"},
    "back-summon.png": {"base": (24, 24, 24), "ring": (48, 48, 48), "logo": "white"},
}


def whirlpool(base: tuple[int, int, int], ring: tuple[int, int, int]) -> Image.Image:
    """The printed swirl: a constant-phase spiral in polar coordinates."""
    tw, th = BACK_SIZE
    b = np.array(base, np.float32)
    r0 = np.array(ring, np.float32)
    yy, xx = np.mgrid[0:th, 0:tw].astype(np.float32)
    x = (xx - tw * 0.5) / tw
    y = (yy - th * 0.5) / th
    radius = np.hypot(x, y) * 1.55
    theta = np.arctan2(y, x)
    phase = np.sin(3 * theta + 1.15 * 2 * np.pi * radius * 2.2)
    mix = np.clip(phase / 0.30 * 0.5 + 0.5, 0, 1)
    mix *= np.clip(1.15 - radius * 0.85, 0, 1)          # keep the edge clean
    out = b[None, None, :] * (1 - mix[:, :, None]) + r0[None, None, :] * mix[:, :, None]
    return Image.fromarray(out.astype(np.uint8), "RGB")


def white_logo(logo: Image.Image) -> Image.Image:
    a = np.array(logo.convert("RGBA"))
    a[a[:, :, 3] > 8, 0:3] = 255
    return Image.fromarray(a, "RGBA")


def build_backs() -> None:
    print(f"card backs: {BACK_SIZE[0]}x{BACK_SIZE[1]}")
    logo_path = BRAND_OUT / "logo.webp"
    if not logo_path.exists():
        print("  !! run build_brand first", file=sys.stderr)
        return
    logo_dark = Image.open(logo_path).convert("RGBA")
    logo_white = white_logo(logo_dark)
    tw, th = BACK_SIZE

    for out_name, style in BACK_STYLES.items():
        card = whirlpool(style["base"], style["ring"])
        logo = logo_white if style["logo"] == "white" else logo_dark
        lw = int(tw * 0.78)
        lh = max(1, round(logo.height * lw / logo.width))
        card.paste(logo.resize((lw, lh), Image.LANCZOS), ((tw - lw) // 2, (th - lh) // 2), logo.resize((lw, lh), Image.LANCZOS))

        draw = ImageDraw.Draw(card)
        inset = int(tw * 0.040)
        draw.rounded_rectangle(
            [inset, inset, tw - inset - 1, th - inset - 1],
            radius=int(tw * 0.030),
            outline=(255, 255, 255),
            width=max(2, round(inset * 0.45)),
        )
        save_webp(card, SKINS_OUT / out_name, 92)


# ----------------------------------------------------------------------- 3. playmats


def build_playmats() -> None:
    print(f"playmats: -> {PLAYMAT_SIZE[0]}x{PLAYMAT_SIZE[1]}")

    vs = Image.open(SRC / "playmat001.webp").convert("RGBA")
    save_webp(cover_resize(vs.crop(alpha_bbox(vs)), PLAYMAT_SIZE).convert("RGB"), SKINS_OUT / "playmat-vs.webp", PLAYMAT_QUALITY)

    arriving = Image.open(SRC / "playmat-2027.png").convert("RGBA")
    save_webp(cover_resize(arriving.crop(alpha_bbox(arriving)), PLAYMAT_SIZE).convert("RGB"), SKINS_OUT / "playmat-2027.webp", PLAYMAT_QUALITY)

    keyvisual = Image.open(SRC / "mv_illust.webp").convert("RGBA")
    save_webp(blurred_backdrop(keyvisual, PLAYMAT_SIZE), SKINS_OUT / "playmat-keyvisual.webp", PLAYMAT_QUALITY)

    for stale in ("playmat-vs.png", "playmat-2027.png", "playmat-keyvisual.jpg"):
        (SKINS_OUT / stale).unlink(missing_ok=True)


# ------------------------------------------------------------------------- 4. brand


def build_brand() -> None:
    print("brand: logo")
    tmp = SRC / ".logo.webp"
    tmp.write_bytes(fetch(f"{OFFICIAL}/images/common/logo.webp"))
    try:
        save_webp(Image.open(tmp).convert("RGBA"), BRAND_OUT / "logo.webp", 92)
    finally:
        tmp.unlink(missing_ok=True)


# ------------------------------------------------------------------------- 5. promo

# card02 and card07 return 404 on the official site, so only ten renders exist.
PROMO_RENDERS = ["01", "03", "04", "05", "06", "08", "09", "10", "11", "12"]

# The four promo cards that are actually playable: render -> card id.
PROMO_PLAYABLE = {"01": "P-001", "03": "P-002", "04": "P-003", "05": "P-004"}


def build_promo() -> None:
    print(f"promo renders: {len(PROMO_RENDERS)}")
    for num in PROMO_RENDERS:
        raw = fetch(f"{OFFICIAL}/images/welcome/card/jp/card{num}.webp")
        tmp = SRC / f".promo{num}.webp"
        tmp.write_bytes(raw)
        try:
            im = Image.open(tmp).convert("RGB")
            save_webp(im, PROMO_OUT / f"card{num}.webp", 86)
            card_id = PROMO_PLAYABLE.get(num)
            if card_id:
                save_webp(im, CARDS_OUT / f"{card_id}.webp", 86)
        finally:
            tmp.unlink(missing_ok=True)


# ---------------------------------------------------------------------------- main


def main() -> int:
    steps = [build_brand, build_cards, build_backs, build_playmats, build_promo]
    failures: list[str] = []
    for step in steps:
        try:
            step()
        except (urllib.error.URLError, OSError) as exc:
            print(f"!! {step.__name__} failed: {exc}", file=sys.stderr)
            failures.append(step.__name__)
    if failures:
        print(f"incomplete: {', '.join(failures)}", file=sys.stderr)
        return 1
    print("done")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
