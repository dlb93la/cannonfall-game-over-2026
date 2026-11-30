"""Build Meridian's roof towers, signal-tower fittings, and separate powered windows."""
from collections import defaultdict
from pathlib import Path
import math
import random
import runpy
from PIL import Image, ImageDraw


part = runpy.run_path(str(Path(__file__).with_name("build-meridian-transit.py")))
box, face, prism = (part[name] for name in ("box", "face", "prism"))
write, mesh = part["write"], part["MESH"]
footprint = part["dock_outline"]

PALETTE = {
    "foundation": ((.08, .14, .19), (.013, .022, .032)),
    "ceramic": ((.24, .28, .31), (.024, .027, .031)),
    "titanium": ((.24, .36, .42), (.019, .030, .039)),
    "slate": ((.10, .21, .25), (.013, .035, .049)),
    "carbon": ((.052, .082, .125), (.009, .018, .028)),
    "copper": ((.43, .22, .126), (.049, .017, .010)),
    "glass": ((.061, .16, .225), (.010, .026, .055)),
    "celadon": ((.17, .32, .30), (.025, .055, .043)),
    "garden": ((.12, .27, .22), (.010, .027, .017)),
    "cold window": ((.22, .59, .75), (.11, .33, .51)),
    "warm window": ((.87, .61, .34), (.56, .29, .12)),
    "occupied window": ((.68, .43, .24), (.32, .15, .052)),
    "lintel": ((.32, .31, .32), (.026, .022, .025)),
    "cyan trace": ((.30, .77, .92), (.40, .83, .99)),
    "roof red": ((.91, .19, .10), (.91, .12, .06)),
}
part["PALETTE"].update(PALETTE)
WINDOW_MESH = defaultdict(list)
CLADDING = "colony-facade.jpg"
TEXTURED = {"foundation", "ceramic", "titanium", "slate", "carbon", "copper", "celadon", "lintel"}


def facade_texture():
    rng = random.Random(581)
    size = 512
    image = Image.new("RGB", (size, size))
    pixels = []
    for y in range(size):
        row = y // 64
        for x in range(size):
            col = ((x + row % 2 * 64) % size) // 128
            seam = (x + row % 2 * 64) % 128
            level = y % 64
            stone = 222 + ((row * 13 + col * 11) % 23) - 11
            stone += round(5 * math.sin(x * math.tau / 64 + math.sin(y * math.tau / 128)))
            stone += rng.randrange(-8, 9)
            stone -= 51 if level < 2 or seam < 2 else 19 if level < 5 else 0
            stone += 10 if level in (5, 6) else 0
            pixels.append((stone, max(0, stone - 4), max(0, stone - 8)))
    image.putdata(pixels)
    draw = ImageDraw.Draw(image)
    for _ in range(120):
        x, y = rng.randrange(512), rng.randrange(512)
        draw.line((x, y, x + rng.randrange(-2, 3), y + rng.randrange(4, 21)), fill=(183, 178, 175))
    image.save(part["ROOT"] / CLADDING, quality=87, optimize=True)


def write_facades(name):
    surfaces = {
        key: {"name": key, "doubleSided": True, "emissiveFactor": emissive,
              "pbrMetallicRoughness": {"baseColorFactor": [*base, 1],
                                       "metallicFactor": .12, "roughnessFactor": .85}}
        for key, (base, emissive) in PALETTE.items()
    }

    def shade(material, position, normal):
        _, y, _ = position
        ambient = min(1, .64 + max(0, y - .10) * .09)
        facing = .85 + .10 * max(0, normal[1]) + .05 * max(0, -normal[2])
        level = ambient * facing
        return (level, level, min(1, level * 1.04))

    write(name, materials=surfaces, vertex_color=shade, surface_texture=(CLADDING, TEXTURED))


def window(material, *points):
    # Keep every light in a separate mesh so it dies with the district's power.
    previous = len(mesh[material])
    face(material, *points)
    WINDOW_MESH[material].extend(mesh[material][previous:])
    del mesh[material][previous:]


def pane(center_x, center_z, bottom, top, w, d, facing, inset=0):
    nx, nz = facing
    cx = center_x + nx * (d / 2 + inset)
    cz = center_z + nz * (d / 2 + inset)
    tx, tz = nz * w / 2, -nx * w / 2
    return ((cx - tx, bottom, cz - tz), (cx + tx, bottom, cz + tz),
            (cx + tx, top, cz + tz), (cx - tx, top, cz - tz))


def facade(x, z, y, height, w, d, kind, seed):
    rng = random.Random(seed)
    roof = y + height
    facade_material = ("titanium", "slate", "ceramic", "celadon")[kind]
    trim = ("ceramic", "copper", "titanium", "ceramic")[kind]
    floors = max(2, round(height / .81))
    step = height / floors
    part["hull"](facade_material, footprint(x, z, w, d, min(w, d) * .14), y, roof, 1)
    for offset, scale in ((.025, 1.07),) if height < 2.1 else ((.025, 1.07), (.13, 1.11)):
        part["hull"](trim, footprint(x, z, w * scale, d * scale, min(w, d) * .15),
                     y + offset -.055, y + offset, 1)
        part["hull"](trim, footprint(x, z, w * scale, d * scale, min(w, d) * .15),
                     roof + offset -.065, roof + offset, 1)

    if kind in (0, 3):
        # Proud structural fins, staggered at the two facade corners.
        for sx in (-1, 1):
            for sz in (-1, 1):
                box(trim, x + sx * w * .40, y + height * .47, z + sz * d * .43,
                    w * .14, height * .89, d * .09)

    sides = ((0, -1, w, d), (0, 1, w, d), (-1, 0, d, w), (1, 0, d, w))
    for nx, nz, width, depth in sides:
        span = width * .70
        bays = max(2, min(4, round(span / .26)))
        # One full-height mullion covers the same span at every level.
        for bay in range(1, bays):
            offset = bay * span / bays - span / 2
            xx, zz = x + nz * offset, z - nx * offset
            face("carbon", *pane(xx, zz, y + .08, roof - .07, .022, depth, (nx, nz), .016))
        for level in range(floors):
            yy = y + (level + .18) * step
            end = yy + step * (.61 if kind != 2 else .53)
            face("glass", *pane(x, z, yy, end, span, depth, (nx, nz), .006))
            if kind == 2 and (level in (1, floors - 2)):
                box(trim, x + nx * depth / 2, end + .043, z + nz * depth / 2,
                    .092 if nx else span * 1.24, .061, span * 1.24 if nx else .092)
            for bay in range(bays):
                offset = (bay + .5) * span / bays - span / 2
                xx, zz = x + nz * offset, z - nx * offset
                if rng.random() < (.44 if kind == 3 else .61):
                    shade = rng.choices(("warm window", "occupied window", "cold window"), (.52, .31, .17))[0]
                    reveal = step * rng.uniform(.34, .55)
                    window(shade, *pane(xx, zz, yy + .025, yy + reveal, span / bays * rng.uniform(.36, .78),
                                       depth, (nx, nz), .02))
            if kind in (1, 2) or height < 2.15:
                a, b, _, _ = pane(x, z, yy, end, span * 1.05, depth, (nx, nz), .012)
                c, edge, _, _ = pane(x, z, yy - .055, end, span * 1.05, depth, (nx, nz), .137)
                face("lintel", a, b, edge, c)
                a, b, _, _ = pane(x, z, end, end + .1, span * 1.05, depth, (nx, nz), .012)
                c, edge, _, _ = pane(x, z, end + .073, end + .1, span * 1.05, depth, (nx, nz), .158)
                face("carbon", a, b, edge, c)
        if kind in (0, 1):
            for sign in (-1, 1):
                offset = sign * width * .41
                xx, zz = x + nz * offset, z - nx * offset
                face("carbon", *pane(xx, zz, y + .20, roof - .05, .038, depth, (nx, nz), .019))
                for start in (y + .24, roof - min(height * .39, .86)):
                    window("cyan trace", *pane(xx, zz, start, start + min(height * .24, .56), .018,
                                               depth, (nx, nz), .024))

    if kind == 0:
        part["hull"]("carbon", footprint(x, z, w * .53, d * .57, min(w, d) * .14), roof + .11, roof + .41, .83)
        box("titanium", x, roof + .54, z, .052, .33, .060)
        box("copper", x, roof + .697, z, .11, .041, .108)
        for side in (-1, 1):
            xx = x + w * .29 * side
            prism("slate", (xx, roof + .10, z - d * .25), (xx, roof + .37, z + d * .20), .13, .045, 4)
    elif kind == 1:
        for side in (-1, 1):
            zz = z + side * d * .24
            box("carbon", x, roof + .22, zz, w * .64, .25, d * .24)
            for stripe in range(4):
                box("titanium", x, roof + .36, zz + (stripe - 1.5) * d * .048, w * .58, .028, .026)
    elif kind == 2:
        box("foundation", x, roof + .115, z, w * .68, .10, d * .62)
        for row in (-1, 1):
            zz = z + row * d * .22
            box("titanium", x, roof + .19, zz, w * .61, .17, d * .19)
            box("garden", x, roof + .29, zz, w * .51, .12, d * .13)
    else:
        box("ceramic", x, roof + .25, z, w * .50, .32, d * .72)
        box("slate", x, roof + .43, z, w * .52, .084, d * .76)
        for sign in (-1, 1):
            xx = x + sign * w * .34
            prism("titanium", (xx, roof + .05, z), (xx, roof + .56, z), .032, .032, 4)
            window("roof red", *pane(xx, z, roof + .526, roof + .56, .045, .063, (0, -1)))


def district_roofs(index):
    _, doc, data = part["read_city_model"](f"colony-district-{index}")
    parts = []
    for primitive in doc["meshes"][0]["primitives"]:
        attributes = primitive["attributes"]
        positions = part["city_vectors"](doc, data, attributes["POSITION"])
        normals = part["city_vectors"](doc, data, attributes["NORMAL"])
        indices = [entry[0] for entry in part["city_vectors"](doc, data, primitive["indices"])]
        parts.append((positions, normals, indices))
    return sorted(part["roof_surfaces"](parts), key=lambda r: r[3] * r[4], reverse=True)


def skywalk(first, second, height):
    ax, az = first[:2]
    bx, bz = second[:2]
    length = math.hypot(bx - ax, bz - az)
    if length < 2 or length > 7:
        return
    dx, dz = (bx - ax) / length, (bz - az) / length
    side_x, side_z = -dz, dx

    def lane(travel, sideways, y):
        return (ax + dx * travel + side_x * sideways, y, az + dz * travel + side_z * sideways)

    for sign in (-1, 1):
        side = sign * .34
        for y in (height - .08, height + .44):
            prism("titanium", lane(0, side, y), lane(length, side, y), .079, .063, 4)
        for index in range(8):
            start, end = index * length / 8, (index + 1) * length / 8
            prism("ceramic", lane(start, side, height - .05), lane(start, side, height + .46), .032, .041, 4)
            prism("slate", lane(start, side, height - .05), lane(end, side, height + .32), .026, .033, 4)
            window("cyan trace", lane(start + .10, side * 1.10, height + .38),
                   lane(end - .10, side * 1.10, height + .38), lane(end - .10, side * 1.10, height + .41),
                   lane(start + .10, side * 1.10, height + .41))
        face("glass", lane(0, side, height + .03), lane(length, side, height + .03),
             lane(length, side, height + .39), lane(0, side, height + .39))
    face("foundation", lane(0, -.34, height), lane(length, -.34, height), lane(length, .34, height), lane(0, .34, height))


def relay_apartments(x, z, y, w, d, height):
    # A stepped residence adds a different silhouette to the long approach.
    for tier, proportion in enumerate((1.0, .79, .55)):
        bottom = y + height * (.40 * min(tier, 1) + .33 * max(0, tier - 1))
        rise = height * (.40, .33, .27)[tier]
        width, depth = w * proportion, d * proportion
        xx = x + w * .073 * tier
        zz = z - d * .045 * tier
        shape = footprint(xx, zz, width, depth, min(width, depth) * .20)
        part["hull"]("carbon", shape, bottom, bottom + rise, .98)
        for level in range(2):
            low = bottom + rise * (.15 + level * .43)
            high = low + rise * .24
            for nx, nz, span, step in ((0, -1, width, depth), (0, 1, width, depth),
                                       (-1, 0, depth, width), (1, 0, depth, width)):
                for sign in (-1, 1):
                    bx, bz = xx + nz * sign * span * .19, zz - nx * sign * span * .19
                    face("glass", *pane(bx, bz, low, high, span * .30, step, (nx, nz), .012))
                    window("occupied window" if (level + tier) % 2 else "warm window",
                           *pane(bx, bz, low + .025, high - .022, span * .21, step, (nx, nz), .018))
        part["hull"]("titanium", footprint(xx, zz, width * 1.09, depth * 1.08, min(width, depth) * .23),
                     bottom + rise - .075, bottom + rise + .045, .97)
        for sign in (-1, 1):
            part["prism"]("lintel", (xx + sign * width * .30, bottom + .06, zz - depth * .48),
                          (xx + sign * width * .32, bottom + rise, zz - depth * .49), .068, .058, 4)
    box("slate", x + w * .146, y + height + .10, z - d * .09, w * .30, .20, d * .30)
    prism("titanium", (x + w * .146, y + height, z), (x + w * .146, y + height + .66, z), .029, .029, 4)
    window("roof red", *pane(x + w * .146, z, y + height + .62, y + height + .68, .057, .060, (0, -1)))


def district(index):
    # The front row stays below the eye line of Canal 07. Tall buildings sit behind the tower.
    limit = (2, 2, 2, 3, 1, 3, 4, 4, 4)[index]
    candidates = [r for r in district_roofs(index) if min(r[3:]) > .80]
    for number, (x, z, y, w, d) in enumerate(candidates[:limit]):
        kind = (index + number * 3) % 4
        base = (1.6, 2.0, 2.5, 2.85, 1.45, 3.35, 4.60, 5.55, 5.25)[index]
        height = base - number * .47
        coverage = .88 if number == 0 else .82
        if number == 0 and index in (0, 6, 8):
            relay_apartments(x, z, y -.085, w * coverage, d * coverage, height * (1.28 if index == 0 else 1.07))
            continue
        facade(x, z, y -.085, height, w * coverage, d * coverage, kind, seed=358 + 17 * index + number)
        if number == 0 and limit >= 2 and height > 2.0:
            box("foundation", x, y + height - .075, z, w * .65, .23, d * .68)
            facade(x + w * .052, z - d * .041, y + height + .043, .60 if index < 6 else 1.02,
                   w * .61, d * .64, (kind + 1) % 4, seed=507 + index)
    if index in (3, 6, 7) and len(candidates) >= 2:
        first, second = candidates[:2]
        skywalk(first, second, max(first[2], second[2]) + .82)
    write_facades(f"colony-architecture-{index}")
    mesh.update(WINDOW_MESH)
    write(f"colony-architecture-light-{index}")
    WINDOW_MESH.clear()


def signal_tower():
    # Fittings follow the real signal tower, including its fall in the loss cinematic.
    for i in range(8):
        angle = math.tau * (i + .5) / 8
        u, v = math.cos(angle), math.sin(angle)
        x, z = u * 1.14, v * 1.14
        prism("carbon", (x * 1.21, .55, z * 1.21), (x * .85, 4.51, z * .85), .069, .095, 4)
        for y in (1.18, 2.72, 4.37):
            prism("titanium", (x * 1.03, y - .12, z * 1.03), (x * 1.18, y + .13, z * 1.18), .071, .102, 4)
        xx, zz = u * 1.41, v * 1.41
        box("foundation", xx, .36, zz, .22, .33, .22)
        box("titanium", xx, .55, zz, .16, .12, .16)
        prism("ceramic", (u * .42, 5.52, v * .42), (u * .95, 4.93, v * .95), .088, .10, 4)
    for side in (-1, 1):
        x = side * .34
        box("titanium", x, .65, -1.28, .10, .87, .10)
        box("carbon", x, 1.13, -1.30, .13, .12, .17)
        window("cyan trace", *pane(x, -1.35, .43, .90, .037, .13, (0, -1)))
    for floor in range(4):
        y = .208 + floor * .057
        box("slate", 0, y, -1.73 + floor * .102, 1.36 - floor * .07, .089, .41)
    for yaw in (0, math.pi/2, math.pi, -math.pi/2):
        x, z = math.sin(yaw), math.cos(yaw)
        for dx in (-.05, .05):
            prism("titanium", (-z * dx + x * .51, 5.6, x * dx + z * .51),
                  (-z * dx + x * .28, 6.39, x * dx + z * .28), .037, .037, 4)
        prism("copper", (x * .36, 6.08, z * .36), (x * .70, 6.08, z * .70), .062, .041, 4)
        window("roof red", *pane(x * .68, z * .68, 6.07, 6.13, .092, .08, (0, -1)))
    # Vertical service spine reads from across the canal and falls with the tower.
    for y in (.98, 2.53, 4.08):
        part["hull"]("lintel", footprint(0, 0, 2.67, 2.67, .36), y, y + .14, .95)
    for x in (-.49, .49):
        box("carbon", x, 2.64, -1.23, .23, 3.47, .11)
        box("copper", x + .028, 2.68, -1.303, .034, 3.33, .042)
    for y in (1.45, 2.96, 4.40):
        window("occupied window", *pane(0, -1.32, y, y + .18, .57, .16, (0, -1)))
    write_facades("colony-signal-fittings")
    mesh.update(WINDOW_MESH)
    write("colony-signal-lights")
    WINDOW_MESH.clear()


if __name__ == "__main__":
    facade_texture()
    for index in range(9):
        district(index)
    signal_tower()
