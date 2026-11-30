"""Build Vector Sentinel's hybrid chassis and reusable hydraulic claw parts."""

from importlib import import_module
from math import cos, hypot, sin, tau
from random import Random

from PIL import Image, ImageDraw, ImageFilter

mesh = import_module("build-meridian-transit")
box, face, hull, prism = mesh.box, mesh.face, mesh.hull, mesh.prism

PALETTE = {
    "chassis": ((.14, .18, .24), (.018, .023, .035), .62, .40),
    "graphite": ((.23, .29, .37), (.028, .036, .050), .57, .38),
    "edge": ((.40, .47, .55), (.048, .057, .071), .72, .29),
    "ceramic": ((.93, .96, .99), (.108, .121, .146), .24, .39),
    "ceramic_edge": ((.57, .64, .73), (.077, .093, .124), .57, .34),
    "inner": ((.018, .024, .032), (.006, .007, .010), .15, .57),
    "chrome": ((.79, .85, .94), (.118, .137, .174), .74, .23),
    "alloy": ((.34, .40, .50), (.041, .050, .071), .70, .32),
    "amber": ((.94, .263, .025), (1, .265, .022), .20, .37),
    "hot": ((1, .68, .21), (1, .61, .14), .09, .30),
    "missile_red": ((.60, .033, .054), (.20, .012, .019), .48, .35),
}
MATERIALS = {
    key: {
        "name": key,
        "doubleSided": True,
        "emissiveFactor": glow,
        "pbrMetallicRoughness": {
            "baseColorFactor": [*base, 1],
            "metallicFactor": metal,
            "roughnessFactor": roughness,
        },
    }
    for key, (base, glow, metal, roughness) in PALETTE.items()
}


WEAR_MAP = "sentinel-wear.png"
WEAR_SURFACES = {"ceramic", "ceramic_edge", "edge", "graphite"}


def write(part, weathered=True):
    surface = (WEAR_MAP, WEAR_SURFACES) if weathered else None
    mesh.write("sentinel-" + part, materials=MATERIALS, surface_texture=surface)


def armor_wear():
    """Bake soot, abrasion and exposed steel into one tileable albedo map."""
    rng = Random(7231)
    size = 512
    soot = Image.new("RGB", (size * 3, size * 3), (254, 253, 251))
    draw = ImageDraw.Draw(soot)
    marks = [(rng.randrange(size), rng.randrange(size), rng.randint(18, 84), rng.randint(7, 42),
              rng.randint(104, 197)) for _ in range(20)]
    for x, y, w, h, shade in marks:
        for dx in (0, size, size * 2):
            for dy in (0, size, size * 2):
                draw.ellipse((x + dx - w, y + dy - h, x + dx + w, y + dy + h),
                             fill=(shade + 14, shade + 5, shade - 4))
    wear = soot.filter(ImageFilter.GaussianBlur(9)).crop((size, size, size * 2, size * 2))
    draw = ImageDraw.Draw(wear)
    for _ in range(1150):
        x, y = rng.randrange(size), rng.randrange(size)
        shade = rng.randint(173, 239)
        draw.point((x, y), fill=(shade + 5, shade + 1, shade - 4))
    for _ in range(32):
        x, y = rng.randrange(size), rng.randrange(size)
        length = rng.randint(7, 55)
        slant = rng.randint(1, 9)
        width = rng.choice((1, 2, 3, 4, 5))
        for dx in (-size, 0):
            for dy in (-size, 0):
                line = (x + dx, y + dy, x + dx + length, y + dy + slant)
                draw.line(line, fill=(112, 115, 119), width=width)
                draw.line((line[0], line[1] + width, line[2], line[3] + width), fill=(252, 248, 242))
    wear.save(mesh.ROOT / WEAR_MAP, optimize=True)


def lathe(material, profile, segments=28, cap=False, scale_y=1, center=(0, 0)):
    """Join closed radial rings around the local Z axis."""
    rings = [[(center[0] + radius * cos(angle), center[1] + radius * scale_y * sin(angle), z)
              for angle in (tau * index / segments for index in range(segments))]
             for z, radius in profile]
    for front, back in zip(rings, rings[1:]):
        for i in range(segments):
            j = (i + 1) % segments
            face(material, front[i], front[j], back[j], back[i])
    if cap:
        face(material, *rings[0][::-1])
        face(material, *rings[-1])


def band(material, inner, outer, front, back, start, sweep, steps=4, center=(0, 0)):
    """Extrude one visible ring sector, with open space in the middle."""
    cx, cy = center
    loops = [[(cx + radius * cos(a), cy + radius * sin(a), z)
              for a in (start + sweep * i / steps for i in range(steps + 1))]
             for z, radius in ((front, inner), (front, outer), (back, outer), (back, inner))]
    for i in range(steps):
        for outer_row, inner_row in zip(loops, loops[1:] + loops[:1]):
            face(material, outer_row[i], outer_row[i + 1], inner_row[i + 1], inner_row[i])
    if sweep < tau - 1e-5:
        face(material, *(loop[0] for loop in loops))
        face(material, *(loop[steps] for loop in reversed(loops)))


def plate(material, trim, profile, front, back, inset=.87):
    """Beveled armor viewed from -Z. Coordinates in the XY plane."""
    area = sum(x * v - u * y for (x, y), (u, v) in zip(profile, profile[1:] + profile[:1]))
    if area < 0:
        profile = profile[::-1]
    cx = sum(x for x, _ in profile) / len(profile)
    cy = sum(y for _, y in profile) / len(profile)
    surface = [(cx + (x - cx) * inset, cy + (y - cy) * inset, front) for x, y in profile]
    rim = [(x, y, front + min(.14, (back - front) * .52)) for x, y in profile]
    rear = [(x, y, back) for x, y in profile]
    face(material, *surface[::-1])
    face(trim, *rear)
    for high, low in ((surface, rim), (rim, rear)):
        for i in range(len(profile)):
            j = (i + 1) % len(profile)
            face(trim, high[i], high[j], low[j], low[i])


def mirrored(profile, side):
    points = [(x * side, y) for x, y in profile]
    return points[::-1] if side < 0 else points


def chassis():
    lathe("chassis", [(-1.39, 1.79), (-1.09, 2.26), (-.63, 2.49), (.56, 2.46),
                      (1.37, 2.14), (1.85, 1.44)], 32, scale_y=.91)
    lathe("inner", [(1.83, 1.45), (1.98, 1.31)], 24, cap=True, scale_y=.9)
    lathe("graphite", [(-1.22, 1.53), (-1.52, 1.48), (-1.56, 1.38), (-1.55, 1.01)], 32)
    for i in range(12):
        a = (i + .5) * tau / 12
        band("edge", 1.62, 2.26, -1.45, -1.01, a + .025, .435)
        band("ceramic", 1.88, 2.32, -1.475, -1.12, a + .047, .377)
        band("graphite", 1.53, 1.83, -1.55, -1.30, a + .035, .39, 3)
        band("amber", 1.355, 1.42, -1.58, -1.51, a + .07, .37, 3)
        band("alloy", 1.13, 1.24, -1.568, -1.50, a, .48, 3)
        x, y = 1.71 * cos(a + .20), 1.71 * sin(a + .20)
        prism("chrome", (x, y, -1.62), (x, y, -1.52), .047, .047, 6)
    band("inner", 1.13, 1.28, -1.602, -1.33, 0, tau, 30)
    # Mask the state-tinted lens with a solid recess from the triangle to the outer ring.
    triangle = ((0, -.63), (.625, .45), (-.625, .45))
    center_y = .065
    for start, end in zip(triangle, triangle[1:] + triangle[:1]):
        edge = [(start[0] + (end[0] - start[0]) * i / 10,
                 start[1] + (end[1] - start[1]) * i / 10) for i in range(11)]
        outer = [(1.20 * x / hypot(x, y - center_y),
                  center_y + 1.20 * (y - center_y) / hypot(x, y - center_y)) for x, y in edge]
        bevel = [(1.10 * x, center_y + 1.10 * (y - center_y)) for x, y in edge]
        for i in range(10):
            j = i + 1
            face("inner", (*edge[i], -1.677), (*edge[j], -1.677),
                 (*outer[j], -1.624), (*outer[i], -1.624))
            face("alloy", (*edge[i], -1.680), (*edge[j], -1.680),
                 (*bevel[j], -1.695), (*bevel[i], -1.695))
    for side in (-1, 1):
        plate("ceramic", "ceramic_edge", mirrored([
            (0, .57), (1.07, 1.09), (2.15, 1.34), (1.49, 1.86), (.69, 2.19), (0, 2.08)
        ], side), -1.76, -1.17, .88)
        plate("graphite", "chassis", mirrored([
            (.86, .57), (1.30, .47), (1.92, .87), (1.96, 1.18), (1.25, .99)
        ], side), -1.74, -1.30)
        plate("amber", "alloy", mirrored([
            (1.12, .74), (1.48, .66), (1.75, .86), (1.82, 1.00), (1.25, .89)
        ], side), -1.765, -1.65)
        plate("ceramic", "ceramic_edge", mirrored([
            (0, -2.37), (1.01, -1.97), (1.76, -1.33), (1.53, -1.22), (.74, -1.72), (0, -2.02)
        ], side), -1.26, -.57)
        prism("graphite", (side * 1.43, 1.23, .64), (side * 2.09, 1.39, 1.05), .406, .34, 10)
        prism("edge", (side * 1.76, .32, .22), (side * 2.42, .32, .22), .65, .55, 12)
    for i in range(3):
        box("amber", 0, -1.94 - i * .115, -1.305 + i * .065, .50 - i * .075, .048, .041)
    write("shell")


def shoulder():
    prism("chassis", (-.63, 0, .14), (1.12, 0, .14), .62, .54, 12)
    hull("ceramic_edge", [(-.43, -.59), (.57, -.75), (1.28, -.32), (1.35, .40),
                      (.57, .77), (-.34, .60)], -.19, .60)
    hull("ceramic", [(-.45, -.55), (.48, -.73), (1.31, -.43), (1.19, .51),
                     (.43, .73), (-.42, .56)], .45, .82, .73)
    plate("ceramic", "ceramic_edge", [(-.47, .219), (.44, .24), (.98, .44),
                                      (.58, .57), (-.31, .49)], -.70, -.51)
    plate("amber", "alloy", [(-.23, .50), (.66, .54), (1.11, .39), (.43, .35),
                            (-.18, .40)], -.733, -.58)
    band("edge", .334, .56, -.53, -.38, 0, tau, 15, center=(.70, -.02))
    band("amber", .325, .40, -.56, -.51, 0, tau, 14, center=(.70, -.02))
    prism("chassis", (.70, -.02, -.62), (.70, -.02, -.43), .303, .303, 12)
    write("shoulder")


def hydraulic_link():
    """Canonical length of one meter, with collars at either end."""
    box("alloy", 0, 0, 0, .53, .32, .82)
    for x in (-.34, .34):
        prism("inner", (x, 0, -.49), (x, 0, .06), .137, .138, 8)
        prism("chrome", (x, 0, -.38), (x, 0, .47), .086, .086, 8)
        prism("edge", (x, 0, .24), (x, 0, .50), .14, .14, 8)
    prism("alloy", (0, .20, -.41), (0, .20, .44), .092, .087, 8)
    box("amber", 0, .29, .12, .12, .03, .28)
    write("piston", weathered=False)


def wrist():
    lathe("ceramic_edge", [(-.37, .38), (-.31, .58), (.27, .60), (.38, .38)], 16, cap=True)
    band("edge", .35, .52, -.38, -.28, 0, tau, 16)
    band("amber", .30, .37, -.40, -.38, .09, tau - .18, 15)
    box("ceramic", 0, -.13, -.19, 1.03, .45, .49)
    write("pulse")


def jaw():
    # The stout knuckles cup a gap, with gripping faces inside and a hooked steel tip.
    sections = [
        # Center x/y/z, half width and half depth
        (0, .10, .02, .24, .25), (.12, -.19, -.02, .27, .29),
        (.38, -.56, -.10, .25, .26), (.40, -.94, -.22, .23, .22),
        (.22, -1.25, -.35, .19, .18), (-.08, -1.43, -.40, .12, .12),
        (-.37, -1.43, -.42, .042, .058),
    ]
    bevels = ((.60, -1), (1, -.57), (1, .57), (.60, 1),
              (-.60, 1), (-1, .57), (-1, -.57), (-.60, -1))
    rings = []
    for i, (x, y, z, width, depth) in enumerate(sections):
        previous, following = sections[max(0, i - 1)], sections[min(i + 1, len(sections) - 1)]
        dx, dy = following[0] - previous[0], following[1] - previous[1]
        length = hypot(dx, dy)
        rings.append([(x - dy / length * w * width, y + dx / length * w * width, z + d * depth)
                      for w, d in bevels])
    face("alloy", *rings[0][::-1])
    for i, (near, far) in enumerate(zip(rings, rings[1:])):
        for j in range(len(bevels)):
            k = (j + 1) % len(bevels)
            material = ("inner" if j in (4, 5, 6) else "chrome") if i >= 4 else (
                "graphite" if j in (4, 5, 6) else "ceramic_edge" if j in (1, 2, 3) else "ceramic")
            face(material, near[j], near[k], far[k], far[j])
    face("chrome", *rings[-1])
    prism("edge", (0, .025, -.26), (0, .025, -.37), .185, .167, 10)
    prism("amber", (0, .025, -.37), (0, .025, -.39), .092, .092, 8)
    write("claw")


def missile():
    """Low-poly powered missile. The tip points along local +Z."""
    lathe("edge", [(-.91, .21), (-.82, .28), (-.54, .29), (.41, .25)], 8)
    lathe("ceramic_edge", [(-.44, .29), (-.13, .28), (.37, .254), (.48, .235)], 8)
    lathe("missile_red", [(.48, .235), (.66, .198), (.94, .065), (1.04, .013)], 8, cap=True)
    lathe("missile_red", [(-.67, .291), (-.55, .291)], 8)
    lathe("inner", [(-.94, .23), (-.96, .226), (-.96, .139), (-.86, .133)], 8)
    lathe("hot", [(-.905, .135), (-.905, .021)], 8)
    for i in range(4):
        angle = i * tau / 4
        fin = ((.22, -.91), (.48, -.92), (.49, -.69), (.255, -.27))
        sides = [[(cos(angle) * x - sin(angle) * depth, sin(angle) * x + cos(angle) * depth, z)
                  for x, z in fin] for depth in (-.045, .045)]
        face("alloy", *sides[0][::-1])
        face("missile_red", *sides[1])
        for j in range(4):
            k = (j + 1) % 4
            face("missile_red", sides[0][j], sides[0][k], sides[1][k], sides[1][j])
    write("missile", weathered=False)


if __name__ == "__main__":
    armor_wear()
    chassis()
    shoulder()
    hydraulic_link()
    wrist()
    jaw()
    missile()
