"""Build the warship, orbital cannon and Meridian atmosphere as self-contained GLBs."""

from io import BytesIO
import json
import math
import random
from pathlib import Path
from struct import pack
import sys

from PIL import Image, ImageDraw


ARMOR, FACET, TRIM, RECESS, COPPER, COIL, LENS, ION = range(8)
materials = []
for name, base, emission in (
    ("Carbon ablative armor", [.036, .048, .076], [.003, .005, .011]),
    ("Machined gunmetal", [.096, .126, .187], [.007, .011, .018]),
    ("Brushed titanium", [.25, .31, .39], [.038, .05, .075]),
    ("Recessed cooling channel", [.019, .027, .045], [.003, .007, .016]),
    ("Heat-stained copper", [.41, .19, .076], [.105, .043, .017]),
    ("Amber power conduit", [1, .37, .068], [.91, .26, .042]),
    ("Focusing crystal", [1, .71, .34], [1, .53, .16]),
    ("Ion thruster", [.17, .71, .96], [.15, .62, .93]),
):
    materials.append({
        "name": name,
        "doubleSided": True,
        "pbrMetallicRoughness": {
            "baseColorFactor": [*base, 1], "metallicFactor": .32, "roughnessFactor": .52,
        },
        "emissiveFactor": emission,
    })

geometry = [[] for _ in materials]
output_folder = Path(__file__).resolve().parents[1] / "assets/foundry"


def face(material, *vertices):
    start = vertices[0]
    for a, b in zip(vertices[1:], vertices[2:]):
        ux, uy, uz = (x - y for x, y in zip(a, start))
        vx, vy, vz = (x - y for x, y in zip(b, start))
        cross = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        length = math.hypot(*cross)
        if length > 1e-6:
            normal = tuple(value / length for value in cross)
            geometry[material].extend((vertex, normal) for vertex in (start, a, b))


def plate(outline, low, high, cx=0, cz=0, inset=.82, skin=FACET, underside=ARMOR, breach=False):
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, outline[1:] + outline[:1])) < 0:
        outline = outline[::-1]
    bottom = [(x, low, z) for x, z in outline]
    top = [(cx + (x - cx) * inset, high, cz + (z - cz) * inset) for x, z in outline]
    if breach:
        cut = breach_corners(outline)
        rim = [(x, low, z) for x, z in cut]
        recess = [(x, low + .85, z) for x, z in cut]
        flange = [(bay_x + (x - bay_x) * 1.12, low - .025, bay_z + (z - bay_z) * 1.12) for x, z in cut]
        for i, a in enumerate(bottom):
            j = (i + 1) % len(bottom)
            face(underside, a, bottom[j], rim[j], rim[i])
            face(TRIM, flange[i], flange[j], rim[j], rim[i])
            face(COPPER if i % 2 else FACET, rim[i], rim[j], recess[j], recess[i])
            if i % 2 == 0:
                def guide(a, t):
                    x, _, z = rim[a]
                    return (bay_x + (x - bay_x) * t, low - .030, bay_z + (z - bay_z) * t)
                face(COIL, guide(i, 1.028), guide(j, 1.028), guide(j, 1.062), guide(i, 1.062))
        face(RECESS, *recess)
    else:
        face(underside, *bottom)
    face(skin, *reversed(top))
    for i, a in enumerate(bottom):
        j = (i + 1) % len(bottom)
        face(skin if i % 3 else underside, a, top[i], top[j], bottom[j])


def strip(x, y, z, width, length, material, sweep=0):
    face(material, (x - width - sweep, y, z - length), (x + width - sweep, y, z - length),
         (x + width + sweep, y, z + length), (x - width + sweep, y, z + length))


def hoop(profile, origin=(0, 0, 0), turns=28, skip=0, down=False):
    """Spin a stepped cross-section around local +Z, or downward for the belly mount."""
    x, y, z = origin

    def point(radius, depth, index):
        angle = math.tau * index / turns
        a, b = radius * math.cos(angle), radius * math.sin(angle)
        return (x + a, y - depth, z + b) if down else (x + a, y + b, z + depth)

    for (outer, depth, material), (inner, next_depth, _) in zip(profile, profile[1:]):
        for i in range(turns):
            if skip and i % skip == skip - 1:
                continue
            face(material, point(outer, depth, i), point(outer, depth, i + 1),
                 point(inner, next_depth, i + 1), point(inner, next_depth, i))


def hull_coating():
    """A repeatable plate pattern shared by the hull's armor and trim."""
    size = 512
    art = Image.new("RGB", (size, size), (55, 58, 67))
    draw = ImageDraw.Draw(art)
    rng = random.Random(42)
    rows = (
        (0, 95, (0, 128, 287, 403, 512)),
        (95, 224, (0, 203, 367, 512)),
        (224, 321, (0, 91, 254, 416, 512)),
        (321, 439, (0, 147, 302, 512)),
        (439, 512, (0, 113, 281, 388, 512)),
    )
    for row, (y0, y1, cuts) in enumerate(rows):
        for index, (x0, x1) in enumerate(zip(cuts, cuts[1:])):
            tone = 142 + rng.randrange(-17, 29)
            a, b, c, d = x0 + 3, y0 + 3, x1 - 4, y1 - 4
            shape = [(a, b + 10), (a + 10, b), (c - 14, b), (c, b + 14),
                     (c, d), (a + 11, d), (a, d - 13)]
            draw.polygon(shape, (tone, tone + 4, tone + 10), outline=(79, 82, 92), width=2)
            draw.line([shape[0], shape[1], shape[2]], (tone + 23, tone + 27, tone + 32), width=3)
            draw.line([(a + 15, d - 14), (c - 12, d - 14), (c - 12, b + 19)], (tone - 21, tone - 18, tone - 11), width=2)
            for x, y in [(a + 17, b + 15), (c - 19, b + 19), (a + 20, d - 21), (c - 23, d - 21)]:
                draw.ellipse((x - 3, y - 3, x + 3, y + 3), (73, 76, 86))
                draw.point((x, y - 1), (193, 198, 208))
            if (row + index) % 3 == 0:
                x = a + 28
                y = b + 29
                draw.rounded_rectangle((x - 5, y - 5, x + 52, y + 32), radius=5, fill=(82, 87, 98), outline=(61, 64, 75))
                for strip_index in range(4):
                    v = y + strip_index * 7
                    draw.line((x + 2, v, x + 44, v), (38, 46, 58), width=3)
                    draw.line((x + 11, v + 2, x + 43, v + 2), (121, 129, 141))
            if (row + 2 * index) % 5 == 1:
                for stripe in range(3):
                    x = c - 48 + stripe * 11
                    draw.line((x, b + 34, x - 5, b + 52), (186, 134, 82), width=4)
    pixels = art.load()
    for _ in range(12000):
        x, y = rng.randrange(size), rng.randrange(size)
        weather = rng.randrange(-17, 16)
        pixels[x, y] = tuple(max(0, min(255, value + weather)) for value in pixels[x, y])
    output = BytesIO()
    art.save(output, format="PNG", optimize=True)
    return output.getvalue()


def coating_uv(vertex, normal):
    x, y, z = vertex
    nx, ny, nz = map(abs, normal)
    if ny >= max(nx, nz):
        return x / 6.7, z / 7.3
    if nx >= nz:
        return z / 6.7, y / 4.2 + .45
    return x / 6.7, y / 4.2 + .45


def accessor(buffer, views, accessors, vectors):
    offset = len(buffer)
    for vector in vectors:
        buffer.extend(pack("<" + "f" * len(vector), *vector))
    views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(buffer) - offset, "target": 34962})
    accessors.append({
        "bufferView": len(views) - 1, "componentType": 5126, "count": len(vectors),
        "type": f"VEC{len(vectors[0])}",
        "min": [min(axis) for axis in zip(*vectors)],
        "max": [max(axis) for axis in zip(*vectors)],
    })
    return len(accessors) - 1


def save_glb(stem, document, buffer):
    metadata = json.dumps(document, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    output = output_folder / f"{stem}.glb"
    output.write_bytes(pack("<4sII", b"glTF", 2, len(metadata) + len(buffer) + 28)
                       + pack("<I4s", len(metadata), b"JSON") + metadata
                       + pack("<I4s", len(buffer), b"BIN\0") + buffer)
    return output.name


def write_model(stem, label, coating=None):
    buffer, views, accessors, primitives = bytearray(), [], [], []
    used = [material for material, vertices in enumerate(geometry) if vertices]
    surfaces = []
    for index, material in enumerate(used):
        positions, normals = zip(*geometry[material])
        attributes = {"POSITION": accessor(buffer, views, accessors, positions),
                      "NORMAL": accessor(buffer, views, accessors, normals)}
        surface = materials[material]
        if stem in {"alien-warship", "boarding-skiff"}:
            pbr = {**surface["pbrMetallicRoughness"], "metallicFactor": .19, "roughnessFactor": .79}
            surface = {**surface, "pbrMetallicRoughness": pbr}
        if coating and material in (ARMOR, FACET, TRIM):
            attributes["TEXCOORD_0"] = accessor(buffer, views, accessors, [
                coating_uv(vertex, normal) for vertex, normal in geometry[material]])
            surface = {**surface, "pbrMetallicRoughness": {
                **surface["pbrMetallicRoughness"], "baseColorTexture": {"index": 0},
            }}
        surfaces.append(surface)
        primitives.append({"attributes": attributes, "material": index, "mode": 4})
    if coating:
        offset = len(buffer)
        buffer.extend(coating)
        buffer.extend(b"\0" * (-len(buffer) % 4))
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(coating)})
    document = {
        "asset": {"version": "2.0", "generator": "Orbital Foundry warship modeler"},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": label}],
        "meshes": [{"primitives": primitives}], "materials": surfaces,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buffer)}],
    }
    if coating:
        document["images"] = [{"bufferView": len(views) - 1, "mimeType": "image/png", "name": "Warship paneling"}]
        document["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
        document["textures"] = [{"sampler": 0, "source": 0}]
    output = save_glb(stem, document, buffer)
    print(f"{output}: {sum(len(vertices) for vertices in geometry) // 3} triangles, {len(used)} materials")
    for vertices in geometry:
        vertices.clear()


# The asset importer mirrors glTF X. This wing appears at negative X in scene space.
port_wing = [(4.4, -2.5), (8.2, -4.4), (12.4, -3.7), (12, 3.0), (5.1, 8.7)]
bay_x, bay_z = 8.25, .45


def breach_corners(outline):
    corners = []
    for i, (x, z) in enumerate(outline):
        dx, dz = x - bay_x, z - bay_z
        radius = (2.16, 1.96, 2.26, 2.07, 2.22)[i]
        length = math.hypot(dx, dz)
        corners.append((bay_x + dx * radius / length, bay_z + dz * radius / length))
    return corners


def warship():
    # Longitudinal armor, a shadow gap and a second skin make the keel legible from below.
    plate([(-.32, -13.3), (.32, -13.3), (1.85, -7.2), (2.0, -3.1),
           (-2.0, -3.1), (-1.85, -7.2)], -2.34, -1.89, cz=-6.9,
          inset=.92, skin=RECESS, underside=FACET)
    plate([(-.22, -12.6), (.22, -12.6), (1.26, -7.4), (1.36, -3.6),
           (-1.36, -3.6), (-1.26, -7.4)], -2.49, -2.31, cz=-7.2,
          inset=.91, skin=TRIM, underside=ARMOR)
    plate([(0, -15.2), (3.55, -8), (5.7, -1.1), (6.1, 5.5), (4.1, 12.8),
           (-4.1, 12.8), (-6.1, 5.5), (-5.7, -1.1), (-3.55, -8)], -1.28, 1.29, cz=1.25)
    plate([(0, -12.4), (2.05, -6), (3.7, 6.4), (2.2, 11.9),
           (-2.2, 11.9), (-3.7, 6.4), (-2.05, -6)], 1.08, 2.45, cz=2.0)
    plate([(-2.2, 4.5), (2.2, 4.5), (2.4, 10), (-2.4, 10)], 1.93, 3.24, cz=7.7, inset=.64)
    plate([(0, -14.85), (1.5, -9.8), (2.52, -4), (1.64, -2.4),
           (-1.64, -2.4), (-2.52, -4), (-1.5, -9.8)],
          -2.04, -1.22, cz=-7, inset=.88, skin=ARMOR, underside=FACET)
    for side in (-1, 1):
        def shell(points, low, high, cx, cz, inset=.83, skin=FACET, below=ARMOR, breach=False):
            plate([(side * x, z) for x, z in points], low, high, side * cx, cz, inset, skin, below, breach)

        shell(port_wing, -1.7, .65, 7.6, 2.1, breach=side > 0)
        shell([(4.4, 4.3), (10.7, 3.6), (12.3, 7.0), (11.8, 10.1), (4.8, 9.5)],
              -1.09, .54, 8.3, 7.0, .73, ARMOR)
        shell([(10.1, -5.7), (13.45, -10.7), (14.32, -7.3), (14.24, 4.95), (13.42, 8.1),
               (11.8, 12.5), (10.5, 8.1)], -1.56, .92, 12, 2.3, .77)
        shell([(11.8, -6.5), (13.52, -10.96), (14.24, -7.45), (13.7, -2.8), (12.0, -1.3)],
              -1.88, -1.46, 13.3, -5.2, .83, ARMOR, FACET)
        shell([(12.41, -1.38), (14.28, -2.73), (14.16, 5.55), (13.18, 7.65), (11.82, 6.22)],
              -.06, 1.28, 13.6, 2.04, .73, ARMOR)
        # Break the flat wing into a thick leading spar and three nested thrust ribs.
        shell([(5.45, -4.32), (10.05, -6.1), (11.38, -5.55), (9.65, -3.84),
               (6.60, -2.90)], -2.20, -1.63, 8.38, -4.5, .89, RECESS, FACET)
        shell([(6.04, -4.27), (10.23, -5.76), (10.74, -5.32), (9.52, -4.39),
               (6.65, -3.45)], -2.36, -2.16, 8.35, -4.5, .91, FACET, ARMOR)
        for z, width in ((5.05, 1.08), (6.30, 1.34), (7.70, 1.53)):
            shell([(6.55, z - .26), (9.45 + width, z - .78),
                   (9.76 + width, z - .15), (7.64, z + .58)],
                  -1.96, -1.06, 8.72, z, .89, RECESS, FACET)
            strip(side * (9.5 + width * .38), -1.975, z - .26, .045, .30,
                  ION, side * .55)
        for j in range(5):
            z = -5.65 + j * 2.32
            x = 14.07 + .11 * (1 - abs(j - 1) / 3)

            def panel(y, dz, extrude=0):
                return side * (x + extrude), y, z + dz

            face(FACET, panel(-1.02, -1.08), panel(-1.10, .82), panel(-.79, 1.09, -.28),
                 panel(.16, .55, -.25), panel(-.13, -.84, -.26))
            face(RECESS, panel(-.92, -.69, .013), panel(-.98, .56, .013),
                 panel(-.76, .88, -.105), panel(-.47, .37, -.15), panel(-.51, -.72, -.12))
            face(COIL, panel(-.91, -.62, .019), panel(-.95, .62, .019),
                 panel(-.81, .58, -.013), panel(-.78, -.62, -.022))
        shell([(11.35, -4.9), (13.8, -7.3), (13.5, 3.3), (11.92, 9.2), (11.42, 6)],
              -2.08, -1.58, 12.6, 1.7, .87, RECESS, ARMOR)
        shell([(10.9, -.9), (13.3, -1.7), (13, 4.9), (11.7, 8.5), (10.95, 6)],
              .67, 1.78, 12.0, 4.3, .64, FACET)
        shell([(4.5, 5.4), (5.8, 5.2), (5.6, 10.8), (4.2, 12.45), (3.75, 9.4)],
              -1.93, -1.03, 4.8, 8.5, .76, ARMOR, FACET)
        for i in range(6):
            z = -6.8 + i * 2.7
            x = 2.42 + min(i, 3) * .64
            shell([(x, z - .43), (x + .76, z - .7), (x + 1.23, z + .08), (x + .30, z + .68)],
                  -1.58 - (i % 2) * .12, -1.22, x + .58, z, .88, RECESS, FACET)
            strip(side * (x + .63), -1.71, z, .10, .40, COPPER, side * .21)
            strip(side * (x + .53), -1.73, z + .10, .055, .26, COIL, side * .18)
        for i in range(9):
            z = -4.55 + i * 1.34
            x = side * (12.32 - max(0, i - 4) * .145)
            strip(x, -2.09, z, .30, .49, RECESS, side * -.11)
            strip(x, -2.105, z - .13, .221, .129, COIL, side * -.075)
            strip(x - side * .46, -2.10, z - .19, .078, .20, TRIM)
        for i in range(4):
            strip(side * (.5 + i * .42), -2.054, -11.0 + i * 1.16, .041, .33, COIL, side * .12)
            strip(side * (2.4 + i * .18), 1.56, -2.2 + i * 1.1, .064, .30, ION)
        for i in range(6):
            z = -9.14 + i * .95
            x = side * (.59 + i * .092)
            strip(x, -2.503, z, .17, .065, RECESS, side * .07)
            strip(x + side * .045, -2.506, z + .09, .122, .017, TRIM, side * -.04)
        # Recessed drives retain a readable cool trail against the hot cannon.
        for x, y, z, width in ((12.2, -.32, 9.10, 1.19), (4.84, -.41, 11.45, .85)):
            hoop([(width, -.62, ARMOR), (width * 1.10, .36, FACET), (width, .64, TRIM),
                  (width * .85, .64, RECESS), (width * .71, .50, ION), (0, .42, ION)],
                 (side * x, y, z), turns=12)

    hoop([(5.78, 1.28, ARMOR), (5.72, 1.71, FACET), (5.20, 2.07, TRIM),
          (4.68, 2.13, RECESS), (4.02, 2.0, COPPER), (3.48, 1.67, RECESS)],
         (0, 0, .45), down=True)
    hoop([(5.38, 2.04, COIL), (5.10, 2.125, COIL), (4.89, 2.14, RECESS)],
         (0, 0, .45), turns=36, skip=6, down=True)
    write_model("alien-warship", "Meridian invasion warship", hull_coating())
    cut = breach_corners(port_wing)
    plate(cut, -.127, -.014, cx=bay_x, cz=bay_z, inset=.99, skin=FACET, underside=ARMOR)
    for x, z in cut:
        strip((x + bay_x) / 2, -.135, (z + bay_z) / 2, .07, .28, TRIM)
    for material in geometry:
        material[:] = [((x - bay_x, y, z - bay_z), normal) for (x, y, z), normal in material]
    write_model("warship-breach-panel", "Port wing access panel")


def skiff():
    plate([(-.29, -1.12), (.29, -1.12), (.58, -.65), (.50, .34),
           (.26, .91), (0, 1.11), (-.26, .91), (-.50, .34), (-.58, -.65)],
          -.17, .17, cz=-.22, inset=.81, skin=TRIM)
    plate([(-.37, -.54), (.37, -.54), (.37, .22), (.16, .76),
           (-.16, .76), (-.37, .22)], .15, .42, cz=.03, inset=.61, skin=RECESS, underside=FACET)
    for side in (-1, 1):
        points = [(side * x, z) for x, z in ((.32, -.88), (.96, -.78), (.89, -.26), (.48, .25))]
        plate(points, -.055, .13, side * .62, -.45, .89, skin=FACET)
        nacelle = [(side * x, z) for x, z in ((.37, -1.10), (.66, -1.08), (.69, -.70),
                                              (.56, -.37), (.40, -.47))]
        plate(nacelle, -.19, .18, side * .53, -.81, .90, skin=TRIM, underside=FACET)
        hoop([(.139, -.05, TRIM), (.108, 0, RECESS), (.092, -.024, ION), (0, -.026, ION)],
             (side * .52, -.015, -1.12), turns=10)
        strip(side * .70, .132, -.47, .021, .22, ION, side * -.08)
        strip(side * .24, -.177, .36, .038, .19, ION, side * -.059)
        strip(side * .36, .176, .21, .027, .30, COPPER, side * -.085)
        face(TRIM, (0, .316, .67), (side * .17, .322, .32), (side * .24, .288, .09), (0, .253, .67))
    write_model("boarding-skiff", "Meridian boarding skiff")


def armor_fragment():
    hull = [(-.51, -.13), (-.38, -.59), (.19, -.52), (.50, -.29), (.44, .27), (.04, .50), (-.46, .35)]
    plate(hull, -.11, .091, cz=-.08, inset=.87)
    plate([(-.33, -.05), (-.13, -.46), (.31, -.28), (.20, .38), (-.23, .22)],
          -.16, -.106, cz=-.03, inset=.85, skin=RECESS)
    for x in (-.21, .20):
        strip(x, -.164, -.135, .040, .23, FACET, .074)
    strip(.15, .094, .058, .036, .26, COIL, -.13)
    write_model("warship-fragment", "Ruptured warship armor")


def emitter(disabled=False):
    # Local positive Z aims at Meridian. The exit plane matches the beam origin in world.ts.
    crystal = FACET if disabled else LENS
    coils = RECESS if disabled else COIL
    hoop([(2.85, -.46, ARMOR), (3.33, .22, FACET), (3.30, .96, TRIM),
          (3.05, 1.18, ARMOR), (3.18, 1.78, FACET), (3.10, 2.23, TRIM),
          (2.68, 2.37, COPPER), (2.31, 2.42, RECESS), (1.97, 2.27, COPPER),
          (1.73, 2.34, crystal), (0, 2.34, crystal)], turns=32)
    hoop([(3.38, .54, RECESS), (3.36, .69, coils), (3.35, 1.00, COPPER),
          (3.23, 1.13, COPPER)], turns=32, skip=4)
    hoop([(2.76, 2.335, coils), (2.60, 2.382, coils), (2.53, 2.388, coils)], turns=32, skip=4)
    suffix = "-cold" if disabled else ""
    write_model("orbital-emitter" + suffix, "Gimballed orbital cannon emitter" + suffix)


def receiver():
    # The incoming beam reaches Z=0 in the center of the concave crystal.
    hoop([(6.52, 2.36, ARMOR), (6.52, 1.46, FACET), (6.10, .68, TRIM),
          (5.79, .34, COPPER), (5.43, .16, RECESS), (4.82, .30, FACET), (4.30, .69, COPPER),
          (3.73, .87, RECESS), (3.22, .65, COPPER), (2.80, .33, COIL),
          (2.12, .12, LENS), (.86, .02, LENS), (0, 0, LENS)], turns=32)
    hoop([(6.16, .58, RECESS), (5.91, .32, COIL), (5.70, .21, COIL)],
         turns=32, skip=4)
    hoop([(4.34, .60, COIL), (4.04, .71, COIL), (3.77, .78, COPPER)],
         turns=32, skip=4)
    # Eight radial buses make the new lens read as part of the existing accelerator.
    for i in range(8):
        angle = i * math.tau / 8 + math.tau / 16

        def bus(r, w, z):
            return (r * math.cos(angle) - w * math.sin(angle),
                    r * math.sin(angle) + w * math.cos(angle), z)

        for detail in (-1, 1):
            face(FACET, bus(5.91, detail * .65, .32), bus(9.22, detail * .48, 2.01),
                 bus(9.11, detail * .28, 1.52), bus(6.02, detail * .31, -.30))
        face(ARMOR, bus(6.02, -.31, -.30), bus(9.11, -.28, 1.52),
             bus(9.11, .28, 1.52), bus(6.02, .31, -.30))
        face(COIL, bus(6.18, -.11, -.245), bus(8.88, -.11, 1.36),
             bus(8.88, .11, 1.36), bus(6.18, .11, -.245))
    write_model("orbital-receiver", "Orbital cannon keystone lens")


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def periodic_noise(seed):
    rng = random.Random(seed)
    grids = []
    for cells in (5, 11, 25, 53):
        rows = max(3, cells // 3)
        grid = [[rng.random() for _ in range(cells)] for _ in range(rows + 1)]
        grids.append((cells, rows, grid))

    def sample(u, v):
        value = 0
        for (cells, rows, grid), weight in zip(grids, (.50, .28, .15, .07)):
            x = u * cells
            y = max(0, min(rows - .001, v * rows))
            i, j = math.floor(x), math.floor(y)
            a, b = i % cells, (i + 1) % cells
            s, t = smooth(x - i), smooth(y - j)
            value += weight * mix(mix(grid[j][a], grid[j][b], s), mix(grid[j + 1][a], grid[j + 1][b], s), t)
        return value

    return sample


def night_texture():
    width, height = 512, 512
    image = Image.new("RGB", (width, height))
    cloud = periodic_noise(908)
    pixels = []
    for y in range(height):
        v = y / (height - 1)
        for x in range(width):
            u = x / width
            warp = cloud(u, v)
            cloud_height = .67 + .11 * (warp - .5)
            belt = math.exp(-((v - cloud_height) / .20) ** 2)
            cloud_cover = smooth((cloud(u + .09 * warp, .19 + .58 * v) - .37) / .45)
            ambient = smooth((v - .13) / .72)
            dark_below = smooth((v - .85) / .15)
            pixels.append(tuple(round(mix(zenith, low, ambient) + cloud_cover * belt * glow - dark_below * floor)
                                for zenith, low, glow, floor in zip((8, 11, 26), (27, 29, 52), (21, 17, 26), (10, 10, 16))))
    image.putdata(pixels)
    rng = random.Random(341)
    for _ in range(255):
        x = rng.randrange(width)
        y = rng.randrange(int(height * .56))
        light = rng.uniform(13, 78) * (1 - y / height)
        tint = (.71, .82, 1)
        for dx, dy, falloff in ((0, 0, 1), (-1, 0, .18), (1, 0, .18), (0, -1, .15), (0, 1, .15)):
            if not 0 <= y + dy < height:
                continue
            xy = ((x + dx) % width, y + dy)
            image.putpixel(xy, tuple(min(255, int(ch + light * color * falloff)) for ch, color in zip(image.getpixel(xy), tint)))
    return image


def fog_texture():
    width, height = 512, 128
    image = Image.new("RGBA", (width, height))
    cloud = periodic_noise(486)
    pixels = []
    for y in range(height):
        v = y / (height - 1)
        for x in range(width):
            u = x / width
            broad = cloud(u, v)
            veil = cloud(2 * u + broad * .1, .25 + v * .50)
            bank = smooth(v / .53) * (1 - smooth((v - .69) / .31))
            wisps = math.exp(-((v - .57 - (broad - .5) * .40) / .21) ** 2)
            density = bank * (.34 + .42 * broad + .30 * wisps * veil)
            pixels.append((round(21 + 15 * broad), round(25 + 16 * broad), round(43 + 24 * broad), round(255 * density)))
    image.putdata(pixels)
    return image


def atmosphere_model(stem, name, profile, image, blend=False):
    # Closed paths keep the viewport free of diagonal corners and visible vertical seams.
    steps = 48
    points, normals, texels = [], [], []
    for i in range(steps):
        for low, high in zip(profile, profile[1:]):
            quad = []
            for station, (radius, y, v, squareness) in ((i, low), (i, high), (i + 1, high), (i + 1, low)):
                u = station / steps
                angle = u * math.tau
                x, z = math.cos(angle), math.sin(angle)
                square = (abs(x) ** 6 + abs(z) ** 6) ** (-1 / 6)
                span = radius * mix(1, square, squareness)
                quad.append(((x * span, y, z * span), (-x, 0, -z), (u, v)))
            for corner in (0, 2, 1, 0, 3, 2):
                point, normal, uv = quad[corner]
                points.append(point)
                normals.append(normal)
                texels.append(uv)
    buffer, views, accessors = bytearray(), [], []
    attributes = {
        "POSITION": accessor(buffer, views, accessors, points),
        "NORMAL": accessor(buffer, views, accessors, normals),
        "TEXCOORD_0": accessor(buffer, views, accessors, texels),
    }
    source = BytesIO()
    image.save(source, "PNG", optimize=True)
    data = source.getvalue()
    texture_view = len(views)
    views.append({"buffer": 0, "byteOffset": len(buffer), "byteLength": len(data)})
    buffer.extend(data)
    buffer.extend(b"\0" * (-len(buffer) % 4))
    surface = {"name": name, "doubleSided": True, "emissiveTexture": {"index": 0}, "emissiveFactor": [1, 1, 1],
               "pbrMetallicRoughness": {"baseColorFactor": [0, 0, 0, 1], "metallicFactor": 0, "roughnessFactor": 1}}
    if blend:
        surface["alphaMode"] = "BLEND"
        surface["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
    document = {
        "asset": {"version": "2.0", "generator": "Orbital Foundry atmosphere modeler"},
        "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": name}],
        "meshes": [{"primitives": [{"attributes": attributes, "material": 0}]}],
        "materials": [surface],
        "images": [{"bufferView": texture_view, "mimeType": "image/png"}],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"wrapS": 10497, "wrapT": 33071, "magFilter": 9729, "minFilter": 9987}],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buffer)}],
    }
    print(f"{save_glb(stem, document, buffer)}: {len(points) // 3} triangles, one embedded texture")


def meridian_atmosphere():
    atmosphere_model("colony-night", "Meridian night vault", (
        (1.0, -3.4, 1.0, 0), (23.68, -2.0, 1.0, 1), (23.68, 4.25, .88, 1),
        (23.68, 9.4, .74, 1), (23.68, 14.3, .56, 1), (22.5, 18.35, .41, .80),
        (18.2, 21.10, .29, .44), (12.1, 22.20, .17, .20), (5.25, 22.45, .06, 0), (0, 22.48, 0, 0),
    ), night_texture())
    atmosphere_model("colony-fog", "Meridian distance haze", (
        (21.0, -1.02, 1.0, 0), (21.05, 1.65, .76, 0), (21.02, 4.1, .57, 0),
        (20.20, 6.3, .38, 0), (18.6, 9.4, .16, 0), (17.15, 13, 0, 0),
    ), fog_texture(), blend=True)


if __name__ == "__main__":
    if "--atmosphere-only" not in sys.argv:
        warship()
        skiff()
        armor_fragment()
        emitter()
        emitter(disabled=True)
        receiver()
    meridian_atmosphere()
