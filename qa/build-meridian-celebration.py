"""Build a shared hardwood deck and upholstered furniture for the Hard ending."""

import importlib
import math
import random

from PIL import Image, ImageDraw, ImageFilter

mesh = importlib.import_module("build-meridian-transit")


def hardwood():
    rng = random.Random(809)
    size = 512
    image = Image.new("RGB", (size, size))
    pixels = []
    for y in range(size):
        row = y // 64
        shift = (row * 91) % 256
        for x in range(size):
            board = ((x + shift) % size) // 256
            seam = (x + shift) % 256
            look = math.sin(y * math.tau / 19 + .24 * math.sin(x * math.tau / 128))
            grain = math.sin(y * math.tau / 3.7 + .23 * math.sin(x * math.tau / 64))
            tone = 126 + (row * 11 + board * 17) % 25 + 8 * look + 4 * grain + rng.randrange(-4, 5)
            if y % 64 < 2 or seam < 2:
                tone *= .57
            pixels.append(tuple(round(tone * value) for value in (1, .70, .49)))
    image.putdata(pixels)
    knots = Image.new("RGBA", image.size)
    draw = ImageDraw.Draw(knots)
    for x, y in ((111, 34), (406, 209), (204, 326), (299, 474)):
        for radius in (2, 5, 8):
            draw.ellipse((x - radius * 4, y - radius, x + radius * 4, y + radius),
                         outline=(82, 44, 29, 95 if radius == 2 else 61))
    image.paste(knots, mask=knots.filter(ImageFilter.GaussianBlur(.55)).getchannel("A"))
    image.save(mesh.ROOT / "celebration-hardwood.jpg", quality=87, optimize=True)


COLORS = {
    "floor": ((.85, .78, .70), (.045, .028, .018), .87),
    "walnut": ((.32, .17, .09), (.05, .026, .016), .78),
    "upholstery": ((.083, .29, .25), (.014, .036, .030), .92),
    "cushions": ((.118, .35, .302), (.021, .049, .040), .91),
    "piping": ((.169, .40, .33), (.024, .065, .052), .89),
    "linen": ((.79, .64, .42), (.075, .055, .031), 1),
    "rust": ((.51, .19, .102), (.072, .024, .014), 1),
}
SURFACES = {}
for material, (color, emission, roughness) in COLORS.items():
    SURFACES[material] = {
        "name": material,
        "emissiveFactor": emission,
        "pbrMetallicRoughness": {"baseColorFactor": [*color, 1], "metallicFactor": 0,
                                 "roughnessFactor": roughness},
    }


def cushions(material, x, z, w, d, bottom, top):
    outline = mesh.dock_outline(x, z, w, d, min(w, d) * .17)
    middle = (bottom + top) / 2
    face = mesh.face
    lower = [(x + (xx - x) * .90, bottom, z + (zz - z) * .91) for xx, zz in outline]
    middle_ring = [(xx, middle, zz) for xx, zz in outline]
    seam = [(xx, middle + .012, zz) for xx, zz in outline]
    upper = [(x + (xx - x) * .88, top, z + (zz - z) * .90) for xx, zz in outline]
    face(material, *upper[::-1])
    face(material, *lower)
    for i in range(len(outline)):
        nxt = (i + 1) % len(outline)
        for style, low, high in ((material, lower, middle_ring), ("piping", middle_ring, seam),
                                  (material, seam, upper)):
            face(style, low[i], high[i], high[nxt], low[nxt])


def build():
    hardwood()
    mesh.box("floor", 0, 0, 0, 12.55, .416, 11.84)
    mesh.box("walnut", 0, .318, 4.62, 4.04, .092, 1.04)
    cushions("upholstery", 0, 4.62, 4.01, 1.045, .37, .70)
    cushions("upholstery", 0, 5.01, 4.02, .34, .61, 1.37)
    for side in (-1, 1):
        cushions("upholstery", side * 1.88, 4.61, .36, 1.01, .53, 1.11)
        for z in (4.28, 4.96):
            mesh.box("walnut", side * 1.74, .267, z, .134, .13, .13)
        mesh.form("rust" if side < 0 else "linen", side * 1.23, 1.10, 4.861, (.32, .31, .115), sides=10)
    for x in (-1.08, 0, 1.08):
        cushions("cushions", x, 4.51, 1.06, .76, .66, .86)
        cushions("cushions", x, 4.915, 1.04, .24, .84, 1.31)
    mesh.write("celebration-interior", materials=SURFACES,
               surface_texture=("celebration-hardwood.jpg", {"floor"}, lambda p, _: (p[0] / 4.8, p[2] / 3.8)))


if __name__ == "__main__":
    build()
