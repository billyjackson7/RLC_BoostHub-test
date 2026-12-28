"""Draws the emblems of the Rocket League ranks that no longer exist (core/assets/ranks/old/): our own shapes, in the
manner of the emblems of today, no artwork of the game. Needs Pillow. Run from the repo: python scripts/old-rank-emblems.py"""

import math
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 1024  # drawn at four times the size of the files
OUT = os.path.join(os.path.dirname(__file__), "..", "core", "assets", "ranks", "old")

# light, middle, dark, edge, glow
BRONZE = ((255, 214, 176), (214, 130, 62), (92, 48, 18), (255, 226, 200), None)
SILVER = ((250, 252, 255), (160, 170, 182), (74, 80, 90), (255, 255, 255), None)
GOLD = ((255, 244, 176), (240, 190, 34), (120, 78, 6), (255, 250, 214), (255, 190, 40))
TEAL = ((224, 255, 255), (98, 208, 232), (28, 104, 138), (236, 255, 255), (90, 210, 235))
PURPLE = ((250, 244, 255), (176, 128, 240), (82, 42, 156), (255, 255, 255), (150, 90, 240))
RED = ((255, 240, 240), (255, 104, 104), (150, 14, 34), (255, 255, 255), (255, 60, 70))
WHITE = ((255, 255, 255), (240, 240, 248), (190, 190, 206), (255, 255, 255), None)


def ramp(colors, top, bottom):
    """a metal: light at the top, a dark band under the middle, brighter again below"""
    light, mid, dark, _, _ = colors
    stops = [(0.0, light), (0.42, mid), (0.56, dark), (0.6, mid), (1.0, light if colors is SILVER else mid)]
    strip = Image.new("RGB", (1, S))
    for y in range(S):
        k = min(1.0, max(0.0, (y - top) / max(1, bottom - top)))
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= k <= b:
                f = (k - a) / (b - a)
                strip.putpixel((0, y), tuple(round(ca[i] + (cb[i] - ca[i]) * f) for i in range(3)))
                break
    return strip.resize((S, S))


def mask(*polygons, holes=()):
    m = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(m)
    for p in polygons:
        d.polygon(p, fill=255)
    for p in holes:
        d.polygon(p, fill=0)
    return m


def put(img, m, colors, edge=7):
    """fill a mask with the metal and a thin bright edge"""
    box = m.getbbox()
    if not box:
        return
    img.paste(ramp(colors, box[1], box[3]), (0, 0), m)
    inner = m.filter(ImageFilter.MinFilter(2 * edge + 1))
    img.paste(Image.new("RGB", (S, S), colors[3]), (0, 0), ImageChops.subtract(m, inner))


def finish(img, colors, name):
    glow = colors[4]
    if glow:
        halo = Image.new("RGBA", (S, S), glow + (0,))
        halo.putalpha(img.getchannel("A").filter(ImageFilter.GaussianBlur(26)).point(lambda v: int(v * 0.55)))
        halo.alpha_composite(img)
        img = halo
    img.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, name + ".png"), optimize=True)


def canvas():
    return Image.new("RGBA", (S, S), (0, 0, 0, 0))


def scaled(points, k, cx=512, cy=512):
    return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in points]


def mirror(points):
    return [(S - x, y) for x, y in points]


def star(cx, cy, r, inner=0.44, turn=-90):
    out = []
    for i in range(10):
        a = math.radians(turn + i * 36)
        q = r if i % 2 == 0 else r * inner
        out.append((cx + q * math.cos(a), cy + q * math.sin(a)))
    return out


def outline(points, k, cx=512, cy=512):
    return {"polygons": [points], "holes": [scaled(points, k, cx, cy)]}


def chevron(cy, half, height, thick):
    return [(512 - half, cy + height), (512, cy), (512 + half, cy + height), (512 + half, cy + height + thick), (512, cy + thick), (512 - half, cy + height + thick)]


def wings(top, reach, drop):
    left = [(330, top + 170), (512 - reach, top), (512 - reach + 14, top + 150), (300, top + 330 + drop), (372, top + 330)]
    return [left, mirror(left)]


# a shield with the step as bars (Prospect), a hexagon with the step as chevrons (Challenger); Elite: wings and a star
SHIELD = [(512, 150), (800, 250), (800, 560), (700, 760), (512, 890), (324, 760), (224, 560), (224, 250)]
HEX = [(330, 190), (694, 190), (876, 512), (694, 834), (330, 834), (148, 512)]


def prospect(step):
    img = canvas()
    body = scaled(SHIELD, 0.86) if step == 4 else SHIELD
    if step == 4:
        put(img, mask(*wings(300, 420, 20)), BRONZE)
        put(img, mask(body), BRONZE)
        hole = canvas()
        ImageDraw.Draw(hole).polygon(scaled(body, 0.8), fill=(0, 0, 0, 255))
        img.putalpha(ImageChops.subtract(img.getchannel("A"), hole.getchannel("A")))
        put(img, mask(star(512, 512, 170)), BRONZE)
    else:
        put(img, mask(body, holes=[scaled(body, 0.78)]), BRONZE)
        gap, wide = 128, 72
        for i in range(step):
            x = 512 + (i - (step - 1) / 2) * gap
            put(img, mask([(x - wide / 2 + 34, 370), (x + wide / 2 + 34, 370), (x + wide / 2 - 34, 670), (x - wide / 2 - 34, 670)]), BRONZE)
    finish(img, BRONZE, f"prospect-{step}")


def challenger(step):
    img = canvas()
    if step == 4:
        body = scaled(HEX, 0.78)
        put(img, mask(*wings(290, 440, 20)), SILVER)
        put(img, mask(body), SILVER)
        hole = Image.new("L", (S, S), 0)
        ImageDraw.Draw(hole).polygon(scaled(body, 0.8), fill=255)
        img.putalpha(ImageChops.subtract(img.getchannel("A"), hole))
        put(img, mask(star(512, 520, 170)), SILVER)
    else:
        put(img, mask(HEX, holes=[scaled(HEX, 0.82)]), SILVER)
        for i in range(step):
            put(img, mask(chevron(400 + (i - (step - 1) / 2) * 122, 178, 110, 74)), SILVER)
    finish(img, SILVER, f"challenger-{step}")


def stars():
    # Rising Star: an open star that climbs on a tail
    img = canvas()
    s = star(560, 420, 330)
    put(img, mask([(150, 900), (420, 560), (520, 660)], [(300, 930), (520, 690), (590, 730)]), GOLD)
    put(img, mask(s, holes=[scaled(s, 0.66, 560, 420)]), GOLD)
    finish(img, GOLD, "rising-star")
    # Shooting Star: a full star with three streaks behind it
    img = canvas()
    for y, x0, h in ((360, 230, 44), (500, 90, 56), (640, 200, 44)):
        put(img, mask([(x0, y), (640, y - h / 2), (640, y + h / 2)]), GOLD)
    s = star(660, 490, 310, turn=-78)
    put(img, mask(s), GOLD)
    put(img, mask(star(660, 490, 150, turn=-78)), WHITE)
    finish(img, GOLD, "shooting-star")
    # All-Star: a star in a ring
    img = canvas()
    ring = Image.new("L", (S, S), 0)
    d = ImageDraw.Draw(ring)
    d.ellipse((122, 122, 902, 902), fill=255)
    d.ellipse((186, 186, 838, 838), fill=0)
    put(img, ring, GOLD)
    put(img, mask(star(512, 530, 300)), GOLD)
    put(img, mask(star(512, 530, 140)), WHITE)
    finish(img, GOLD, "all-star")
    # Superstar: a star over rays, with a second line around it
    img = canvas()
    rays = []
    for i in range(5):
        a = math.radians(-54 + i * 72)
        c, si = math.cos(a), math.sin(a)
        rays.append([(512 + 230 * c - 46 * si, 530 + 230 * si + 46 * c), (512 + 440 * c, 530 + 440 * si), (512 + 230 * c + 46 * si, 530 + 230 * si - 46 * c)])
    put(img, mask(*rays), GOLD)
    s = star(512, 530, 440)
    put(img, mask(s, holes=[scaled(s, 0.76, 512, 530)]), GOLD)
    put(img, mask(star(512, 530, 250)), WHITE)
    finish(img, GOLD, "superstar")


GEM = [(512, 130), (700, 400), (700, 600), (512, 894), (324, 600), (324, 400)]


def gem(name, colors, wing):
    img = canvas()
    if wing:
        put(img, mask(*wings(210, 470, 0)), colors)
    if wing > 1:
        low = [(300, 640), (150, 600), (200, 720), (390, 830)]
        put(img, mask(low, mirror(low)), colors)
    if not wing:
        side = [(300, 330), (170, 400), (170, 624), (300, 694), (360, 512)]
        put(img, mask(side, mirror(side)), colors)
    put(img, mask(GEM), WHITE)
    hole = Image.new("L", (S, S), 0)
    ImageDraw.Draw(hole).polygon(scaled(GEM, 0.6), fill=255)
    img.putalpha(ImageChops.subtract(img.getchannel("A"), hole))
    put(img, mask(scaled(GEM, 0.42)), colors)
    finish(img, colors, name)


def platinum():
    # the 100 best of 2015: a hexagon with a star
    img = canvas()
    put(img, mask(HEX, holes=[scaled(HEX, 0.82)]), TEAL)
    put(img, mask(star(512, 530, 240)), TEAL)
    finish(img, TEAL, "platinum")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for n in (1, 2, 3, 4):
        prospect(n)
        challenger(n)
    stars()
    gem("champion", PURPLE, 0)
    gem("super-champion", PURPLE, 1)
    gem("grand-champion", RED, 2)
    platinum()
