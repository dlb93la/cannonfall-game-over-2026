"""Build the warship's cannon chamber, deck plates and shared surface maps."""

from importlib import import_module
from math import cos, sin, tau
from random import Random

from PIL import Image, ImageDraw, ImageFilter

mesh = import_module("build-meridian-transit")
box, prism, hull, face = mesh.box, mesh.prism, mesh.hull, mesh.face

SURFACES = {
    "hull": (.079, .086, .089),
    "recess": (.028, .034, .040),
    "enamel": (.105, .19, .20),
    "oxide": (.23, .126, .075),
    "gunmetal": (.19, .20, .205),
    "machined": (.28, .27, .242),
    "ceramic": (.42, .37, .29),
    "copper": (.36, .148, .060),
    "deck": (.32, .33, .333),
    "rubber": (.045, .050, .054),
    "amber": (.50, .24, .070),
    "signal": (.21, .40, .49),
    "heat": (.66, .18, .034),
}
EMISSION = {
    "hull": (.003, .003, .003),
    "gunmetal": (.008, .007, .006),
    "machined": (.012, .010, .008),
    "ceramic": (.012, .009, .005),
    "copper": (.013, .005, .002),
    "deck": (.009, .008, .007),
    "enamel": (.006, .010, .010),
    "oxide": (.012, .006, .003),
    "amber": (.38, .13, .029),
    "signal": (.16, .35, .43),
    "heat": (.45, .103, .013),
}
TEXTURED = {"hull", "gunmetal", "machined", "ceramic", "copper", "enamel", "oxide"}


def material(name):
    return {
        "name": name.title(),
        "doubleSided": True,
        "pbrMetallicRoughness": {
            "baseColorFactor": [*SURFACES[name], 1],
            "metallicFactor": .24 if name in TEXTURED else .05,
            "roughnessFactor": .86 if name in ("deck", "hull", "recess", "rubber", "oxide") else .69,
        },
        "emissiveFactor": EMISSION.get(name, (0, 0, 0)),
    }


def chamber_shadow(model, material, position, normal):
    if material in EMISSION and material in ("amber", "signal", "heat"):
        return (1.0, 1.0, 1.0)
    if model == "plate":
        return (1.0, 1.0, 1.0) if material == "deck" else (.67, .69, .72)
    x, y, _ = position
    nx, ny, nz = normal
    # Bake a broad key and shaded undersides so the silhouette survives in Performance mode.
    facing = max(0, nx * -.37 + ny * .77 + nz * -.51)
    lift = max(0, min(1, (y + (23.3 if model == "accelerator" else 0) - 5) / 24))
    key = .54 + .31 * facing + .10 * lift
    if material in ("machined", "ceramic"):
        key += .045
    tint = .020 if x < 0 else -.012
    return (min(1.0, key + tint), min(1.0, key), min(1.0, key - tint))


def save_model(name, texture="chamber-metal.jpg", surfaces=TEXTURED, uv=mesh.projected_uv):
    mesh.write(
        name,
        materials={name: material(name) for name in mesh.MESH},
        surface_texture=(texture, surfaces, uv),
        vertex_color=lambda material, position, normal: chamber_shadow(name, material, position, normal),
    )


def surface_maps():
    size = 1024
    rng = Random(24117)
    grain = [rng.randrange(-5, 6) for _ in range(size * size)]
    patina = Image.new("L", (9, 9))
    patina.putdata([rng.randrange(110, 158) for _ in range(9 * 9)])
    patina = list(patina.resize((size, size), Image.Resampling.BICUBIC).getdata())
    brushed = [rng.randrange(-4, 5) for _ in range(size)]
    steel = Image.new("RGB", (size, size))
    pixels = []
    for i, n in enumerate(grain):
        v = min(244, max(75, 202 + n // 3 + (patina[i] - 130) // 4 + brushed[i // size]))
        pixels.append((v, v - 3, v - 9))
    steel.putdata(pixels)
    marks = Image.new("RGBA", steel.size)
    draw = ImageDraw.Draw(marks)
    for _ in range(410):
        x, y = rng.randrange(size), rng.randrange(size)
        length = rng.randrange(9, 91)
        draw.line((x, y, x + length, y + 1), fill=(38, 27, 17, rng.randrange(11, 37)), width=1)
        if length > 40:
            draw.line((x + 2, y + 1, x + length, y + 2), fill=(244, 241, 232, 36), width=1)
    steel = Image.alpha_composite(steel.convert("RGBA"), marks).convert("RGB")
    steel.save(mesh.ROOT / "chamber-metal.jpg", quality=88, optimize=True)

    deck = steel.copy()
    overlay = Image.new("RGBA", deck.size)
    shades = ImageDraw.Draw(overlay)
    for y in range(size):
        band = abs((y % 512) - 256) / 256
        shades.line((0, y, size - 1, y), fill=(34, 32, 29, int(46 * band ** 3)))
    deck = Image.alpha_composite(deck.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(deck)
    # Each plate has two removable sheets, recessed fasteners and a service hatch.
    for border in range(28):
        shade = 74 + border * 4
        draw.rectangle((border, border, size - border - 1, size - border - 1),
                       outline=(shade, shade, shade - 3))
    for offset in range(-5, 6):
        shade = 108 + abs(offset) * 7
        draw.line((29, 512 + offset, 994, 512 + offset), fill=(shade, shade, shade - 5), width=1)
    for y in (49, 486, 538, 974):
        for x in (49, 974):
            draw.ellipse((x - 11, y - 11, x + 11, y + 11), fill=(88, 87, 82), outline=(179, 175, 163), width=3)
            draw.line((x - 5, y + 3, x + 5, y - 3), fill=(52, 53, 51), width=3)
    for y in (80, 915):
        for x in range(708, 949, 15):
            draw.line((x, y, x + 3, y + 15), fill=(99, 101, 98), width=5)
            draw.line((x + 4, y + 3, x + 6, y + 13), fill=(168, 166, 157), width=2)
    draw.rounded_rectangle((325, 91, 684, 368), 13, outline=(122, 120, 110), width=4)
    draw.line((325, 369, 684, 369), fill=(198, 190, 174), width=3)
    for x in (80, 928):
        for y in (207, 767):
            draw.line((x - 11, y, x + 11, y), fill=(136, 132, 116), width=3)
            draw.line((x, y - 8, x, y + 8), fill=(136, 132, 116), width=3)
    deck.save(mesh.ROOT / "chamber-deck.jpg", quality=88, optimize=True)


def wall_panel(material, side, outline, inner_x, outer_x):
    inner = [(side * inner_x, y, z) for y, z in outline]
    outer = [(side * outer_x, y, z) for y, z in outline]
    face(material, *inner)
    face(material, *outer[::-1])
    for i, corner in enumerate(inner):
        j = (i + 1) % len(inner)
        face(material, corner, inner[j], outer[j], outer[i])


def side_rib(side, z):
    # Stepped structural ribs stop above the camera's play volume.
    for near, far, width in (
        ((21.5, 2.2), (21.1, 12.2), .82),
        ((21.1, 12.2), (21.25, 25.4), .80),
        ((21.25, 25.4), (18.5, 32.3), .73),
        ((18.5, 32.3), (16.95, 38.8), .57),
    ):
        start = (side * near[0], near[1], z)
        end = (side * far[0], far[1], z)
        prism("gunmetal", start, end, width, .60, 6)
        prism("machined", (start[0] - side * .49, start[1], z + .17),
              (end[0] - side * .49, end[1], z + .17), .12, .26, 4)
    for h in (8.1, 15.2, 22.4):
        box("ceramic", side * 20.67, h, z, .51, .88, 1.10)


def hull_frame():
    for side, ribs in ((-1, (4.8, 14.0, 23.4, 33.2, 42.2)), (1, (5.8, 17.3, 27.1, 38.7, 43.4))):
        box("hull", side * 22.86, 19.5, 24, .72, 38, 46.8)
        box("recess", side * 22.09, 5.8, 24, 1.11, 9.2, 45.8)
        box("gunmetal", side * 20.42, 9.12, 24, 1.12, .47, 40)
        box("machined", side * 19.78, 9.42, 24, .24, .17, 39.8)
        box("gunmetal", side * 22.11, 29.75, 24, .97, .71, 44.0)
        for z in ribs:
            side_rib(side, z)
        for start, end in zip(ribs, ribs[1:]):
            mid = (start + end) / 2
            width = end - start
            panel = [(12.0, start + .64), (12.0, end - .68), (15.6, end - .27),
                     (19.0, end - 1.08), (19.0, start + .9), (16.7, start + .28)]
            wall_panel("gunmetal", side, panel, 21.76, 22.49)
            box("recess", side * 21.57, 15.4, mid, .16, 2.25, width * .63)
            box("machined", side * 21.45, 16.64, mid, .18, .14, width * .63)
            for slot in (-1, 0, 1):
                box("hull", side * 21.40, 15.4, mid + slot * .68, .22, 1.78, .19)
            box("signal", side * 21.36, 16.28, mid - width * .25, .08, .13, .87)
            plate = [(20.0, start + 1.02), (20.0, end - 1.25), (23.1, end - .7),
                     (27.0, end - 1.78), (27.0, start + 1.5), (23.6, start + .58)]
            wall_panel("oxide" if side > 0 else "enamel", side, plate, 22.00, 22.61)
            box("machined", side * 21.80, 24.35, mid, .17, .16, width * .56)
            box("recess", side * 21.78, 24.61, mid, .20, .18, width * .43)
            prism("hull", (side * 21.95, 26.35, start + 1.32),
                  (side * 21.88, 21.3, end - 1.18), .29, .42, 4)
    box("hull", 0, 21.2, 47.25, 47.0, 40.2, .66)
    box("recess", 0, 5.2, 44.78, 44.6, 9.8, .70)
    save_model("frame")


def aft_bulkhead():
    box("recess", 0, 17.3, 1.17, 44, 15.0, .51)
    for i, x in enumerate((-16.7, -10.1, -3.5, 3.5, 10.1, 16.7)):
        box("gunmetal", x, 16.7, 1.52, 6.35, 13.7, .38)
        box("hull", x, 16.95, 1.76, 5.84, 11.4, .22)
        prism("machined", (x - 2.83, 11.5, 1.95), (x + 2.84, 21.95, 1.95), .22, .18, 4)
        box("ceramic", x, 12.10, 2.09, 3.55, 1.56, .16)
        if i % 2 == 0:
            box("signal", x, 18.98, 2.06, 1.20, .17, .09)
    save_model("aft-bulkhead")


def foundry_deck():
    # Port cooling gallery.
    for h, tint in ((18.8, "copper"), (19.95, "machined")):
        prism(tint, (-20.76, h, 4.8), (-20.76, h, 41.9), .38, .38, 8)
        for z in (7.3, 13.8, 19.7, 26.9, 33.6, 39.7):
            prism("hull", (-20.76, h, z - .23), (-20.76, h, z + .23), .43, .43, 8)
    for z in (7.4, 40.2):
        box("gunmetal", -20.94, 24.05, z, 1.3, 5.55, 4.9)
        box("recess", -20.24, 24.05, z, .18, 4.32, 4.04)
        for rib in range(7):
            n = z + (rib - 3) * .48
            prism("machined", (-20.06, 22.22, n + .18), (-20.10, 25.82, n - .18), .15, .13, 4)
        box("enamel", -20.06, 25.92, z, .18, .28, 3.85)
        box("signal", -19.91, 25.92, z + 1.16, .10, .10, .58)
        prism("copper", (-20.95, 18.75, z), (-20.95, 21.38, z), .37, .37, 8)

    # Starboard press maintenance doors, rails and recessed switchgates.
    for z in (9.2, 22.3, 34.4):
        box("recess", 21.44, 14.88, z, 2.05, 8.72, 5.7)
        wall_panel("machined", 1, [(10.75, z - 2.3), (10.75, z + 2.3), (13.2, z + 2.48),
                                  (17.45, z + 1.69), (17.45, z - 1.69), (13.2, z - 2.48)], 20.16, 21.04)
        box("oxide", 20.06, 13.85, z, .17, 5.19, 2.45)
        box("recess", 19.97, 14.15, z, .11, .96, 1.58)
        box("gunmetal", 19.92, 15.17, z, .14, .48, 2.83)
        box("ceramic", 19.90, 11.45, z, .18, .57, 3.38)
        box("copper", 19.78, 11.58, z, .13, .11, 3.08)
        for dy in (0, .46, .92):
            box("rubber", 19.80, 12.22 + dy, z, .08, .13, 1.88)
        # Recessed access well and its armoured power feed.
        box("gunmetal", 20.80, 10.13, z, 1.14, .37, 5.08)
        for offset in (-1.84, 1.84):
            prism("hull", (20.36, 11.0, z + offset), (20.35, 16.8, z + offset), .23, .16, 6)
            prism("machined", (20.12, 16.75, z + offset), (20.51, 18.8, z + offset), .21, .15, 6)
        prism("gunmetal", (21.28, 18.72, z), (21.28, 25.00, z), .52, .52, 8)
        prism("machined", (21.28, 21.72, z), (21.28, 26.25, z), .26, .26, 8)

    # The lower structural ledge is outside the collision rail. It runs around the crucible.
    for side in (-1, 1):
        box("gunmetal", side * 19.66, 8.48, 24, 1.01, .56, 39.5)
        for z in (8.4, 20.6, 33.1, 40.6):
            box("copper", side * 20.02, 8.92, z, .64, .28, 2.5)
    save_model("foundry-deck")


def annular_panel(material, start, end, profile, segments):
    rings = [[(radius * cos(a), radius * sin(a), z)
              for a in (start + (end - start) * i / segments for i in range(segments + 1))]
             for radius, z in profile]
    for row, row_next in zip(rings, rings[1:] + rings[:1]):
        for i in range(segments):
            face(material, row[i], row[i + 1], row_next[i + 1], row_next[i])
    face(material, *(row[0] for row in rings))
    face(material, *(row[-1] for row in reversed(rings)))


def turbine():
    annular_panel("recess", 0, tau, [(0.0, -.62), (2.0, -.62), (2.0, -.18)], 28)
    annular_panel("oxide", 0, tau, [(1.78, .05), (2.28, .19), (2.33, -.24), (1.78, -.55)], 28)
    annular_panel("machined", 0, tau, [(2.02, .18), (2.17, .24), (2.26, .10), (2.02, .04)], 28)
    for i in range(8):
        turn = i * tau / 8
        x, y = cos(turn) * 2.19, sin(turn) * 2.19
        prism("gunmetal", (x, y, .24), (x, y, .34), .075, .075, 5)
        annular_panel("heat", turn + .19, turn + .55,
                      [(1.86, -.06), (1.93, -.04), (1.93, -.21), (1.86, -.24)], 3)
    save_model("coolant-turbine")

    prism("gunmetal", (0, 0, -.32), (0, 0, .22), .44, .44, 12)
    prism("ceramic", (0, 0, .16), (0, 0, .29), .23, .23, 8)
    for i in range(9):
        angle = i * tau / 9
        annular_panel("gunmetal", angle, angle + .30,
                      [(.40, -.19), (1.77, -.11), (1.74, .04), (.37, .16)], 3)
        annular_panel("machined", angle + .03, angle + .055,
                      [(.54, .165), (1.63, .073), (1.63, -.002), (.54, .07)], 1)
    save_model("coolant-turbine-rotor")


def crucible():
    # Keep the crucible ribs several meters below every falling plate.
    for side in (-1, 1):
        for x in (4.7, 11.8, 18.3):
            x *= side
            box("recess", x, 4.16, 24, 1.54, .63, 40)
            box("gunmetal", x, 4.48, 24, .77, .23, 40)
            for i in range(6):
                z = 7.9 + i * 6.42
                box("copper", x, 4.52, z, 1.19, .28, .66)
                if i in (1, 3, 5):
                    box("heat", x, 4.702, z + .62, .37, .08, .46)
        for z in (9.8, 20.1, 30.0, 40.5):
            prism("gunmetal", (side * 20.30, 7.95, z), (side * 14.6, 3.91, z + .65), .46, .48, 6)
            prism("copper", (side * 20.42, 7.68, z + .25), (side * 14.30, 3.59, z + .79), .17, .21, 6)
    for z in (8.8, 21.1, 33.6, 42.0):
        box("recess", 0, 3.66, z, 36.1, .46, .88)
    save_model("crucible-ribs")


def accelerator():
    annular_panel("recess", 0, tau, [(9.72, -1.33), (14.72, -1.20), (14.96, .93), (9.82, 1.25)], 48)
    for i in range(16):
        a = tau * i / 16
        b = a + tau / 16
        annular_panel("gunmetal", a + .012, b - .012,
                      [(11.42, -2.40), (13.75, -2.39), (14.56, -1.47), (14.18, .49), (11.28, .44)], 3)
        annular_panel("ceramic" if i % 4 in (1, 2) else "machined", a + .03, b - .03,
                      [(12.45, -2.57), (13.40, -2.57), (13.67, -2.36), (12.45, -2.33)], 3)
        annular_panel("recess", a + .05, b - .05,
                      [(11.64, -2.47), (12.17, -2.47), (12.22, -2.38), (11.64, -2.37)], 3)
        annular_panel("copper", a + .035, b - .035,
                      [(10.34, -1.58), (11.24, -2.26), (11.25, -1.92), (10.34, -.98)], 3)
        annular_panel("amber", a + .05, b - .06,
                      [(10.88, -2.09), (11.05, -2.23), (11.05, -2.14), (10.88, -2.02)], 2)
        angle = (a + b) * .5
        for rad in (12.03, 13.38):
            x, y = rad * cos(angle), rad * sin(angle)
            prism("recess", (x, y, -2.66), (x, y, -2.32), .16, .16, 6)
    # Four massive clamps feed the same aperture that the Sentinel strikes in the ending.
    for i in range(4):
        angle = tau * (i + .5) / 4
        x, y = cos(angle), sin(angle)
        annular_panel("hull", angle - .144, angle + .144,
                      [(13.43, -2.62), (15.38, -2.25), (16.75, -.41), (15.72, 1.09), (13.64, .71)], 5)
        annular_panel("machined", angle - .113, angle + .113,
                      [(13.85, -2.59), (15.23, -2.35), (15.40, -2.17), (14.04, -2.37)], 4)
        for offset in (-.082, .082):
            turn = angle + offset
            a, b = cos(turn), sin(turn)
            prism("gunmetal", (a * 14.12, b * 14.12, -2.44), (a * 16.08, b * 16.08, -.5), .31, .29, 6)
        prism("heat", (x * 13.72, y * 13.72, -2.76), (x * 14.65, y * 14.65, -2.62), .081, .094, 5)
    save_model("accelerator")


def cannon_relay():
    for side in (-1, 1):
        for girder in (0, 1):
            offset = girder * .61
            route = ((side * (19.9 + offset), 8.18, 35.7),
                     (side * (18.8 + offset), 11.85, 41.0),
                     (side * (16.3 + offset), 16.62, 43.8),
                     (side * (13.1 + offset), 23.75, 45.2))
            for start, end in zip(route, route[1:]):
                prism("gunmetal", start, end, .51, .59, 6)
                line = tuple((p[0] - side * .35, p[1], p[2] - .33) for p in (start, end))
                prism("copper", *line, .105, .11, 6)
            for x, y, z in route[1:-1]:
                box("machined", x, y, z, 1.40, .82, .91)
        box("recess", side * 15.5, 17.25, 44.70, 4.58, 3.20, .78)
        rib_x = side * 15.95
        prism("ceramic", (rib_x, 21.0, 44.03), (side * 19.02, 25.05, 45.0), .66, .20, 6)
        prism("machined", (side * 12.0, 32.65, 43.55), (side * 15.9, 37.55, 46.1), .48, .49, 6)
        for i in range(4):
            box("copper", side * 15.5 + (i - 1.5) * .65, 17.25, 44.24, .18, 2.23, .14)
    save_model("cannon-relay")


def plate():
    outline = [(-3.15, -2.90), (-2.90, -3.15), (2.90, -3.15), (3.15, -2.90),
               (3.15, 2.90), (2.90, 3.15), (-2.90, 3.15), (-3.15, 2.90)]
    hull("hull", outline, -.83, -.09, .976)
    hull("machined", outline, -.14, -.046, .959)
    top = [(x * .944, -.008, z * .944) for x, z in reversed(outline)]
    face("deck", *top)
    for x in (-1.70, 1.70):
        box("gunmetal", x, -.86, 0, .49, .38, 5.93)
    box("recess", 0, -.93, 0, 5.55, .21, .89)
    for z in (-2.70, 2.70):
        box("copper", 0, -.44, z, 5.31, .18, .29)
    save_model("plate", "chamber-deck.jpg", {"deck"}, lambda p, _n: (.5 + p[0] / 6.10, .5 - p[2] / 6.10))


def lava_map():
    size = 512
    cells = 6
    rng = Random(6543)
    veins = [[(rng.uniform(.18, .82), rng.uniform(.18, .82)) for _ in range(cells)]
             for _ in range(cells)]
    noise = Image.new("L", (48, 48))
    noise.putdata([rng.randrange(20, 235) for _ in range(48 * 48)])
    noise = list(noise.resize((size, size), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(2)).getdata())
    pixels = []
    for y in range(size):
        b = y * tau / size
        for x in range(size):
            a = x * tau / size
            u = x * cells / size + .21 * sin(4 * b + 2 * a) + .12 * sin(9 * b + 3 * a)
            v = y * cells / size + .24 * sin(3 * a - 2 * b) + .09 * sin(10 * a + 4 * b)
            column, row = int(u // 1), int(v // 1)
            nearest, runner = 9.0, 9.0
            for gy in (row - 1, row, row + 1):
                for gx in (column - 1, column, column + 1):
                    jitter_x, jitter_y = veins[gy % cells][gx % cells]
                    distance = (gx + jitter_x - u) ** 2 + (gy + jitter_y - v) ** 2
                    if distance < nearest:
                        nearest, runner = distance, nearest
                    elif distance < runner:
                        runner = distance
            n = noise[y * size + x] / 255
            edge = max(0, 1 - (runner - nearest) * (3.3 + n * 2.8))
            current = .60 + .23 * sin(2 * a + 3 * b + sin(a - b)) + .13 * sin(a - 4 * b)
            heat = min(1.0, (edge ** 1.76) * current * (1.06 + n * .45))
            pixels.append((int(25 + n * 29 + heat * 191),
                           int(10 + n * 11 + heat ** 1.38 * 116),
                           int(8 + n * 8 + heat ** 2.8 * 49)))
    image = Image.new("RGB", (size, size))
    image.putdata(pixels)
    image.save(mesh.ROOT / "lava.png", optimize=True)


if __name__ == "__main__":
    surface_maps()
    hull_frame()
    aft_bulkhead()
    foundry_deck()
    accelerator()
    cannon_relay()
    turbine()
    crucible()
    plate()
    lava_map()
