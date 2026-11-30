"""Model the Canal 07 transit stop, its riders, and the city power sectors."""

import json
import math
import random
import sys
import struct
from collections import defaultdict
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1] / "assets" / "foundry"

PALETTE = {
    "steel": ((.12, .17, .23), (.012, .017, .024)),
    "trim": ((.29, .39, .43), (.020, .040, .054)),
    "dark": ((.026, .045, .067), (.004, .010, .019)),
    "rubber": ((.046, .063, .071), (.004, .008, .018)),
    "glass": ((.070, .18, .23), (.011, .024, .039)),
    "copper": ((.46, .19, .072), (.030, .013, .006)),
    "ivory": ((.66, .59, .42), (.070, .050, .028)),
    "teal": ((.050, .28, .34), (.012, .043, .063)),
    "yellow": ((.66, .34, .080), (.064, .037, .009)),
    "skin": ((.47, .29, .20), (.045, .022, .013)),
    "hair": ((.078, .036, .024), (.012, .008, .004)),
    "light_cyan": ((.19, .66, .92), (.35, .91, 1.0)),
    "light_warm": ((1., .61, .25), (.88, .49, .19)),
    "light_ivory": ((.82, .89, .76), (.78, 1.0, .9)),
}
MESH = defaultdict(list)
QUADS = ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
         (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0))


def delta(a, b):
    return tuple(x - y for x, y in zip(a, b))


def face(material, *vertices):
    start = vertices[0]
    for a, b in zip(vertices[1:], vertices[2:]):
        ux, uy, uz = delta(a, start)
        vx, vy, vz = delta(b, start)
        normal = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        length = math.hypot(*normal)
        if length > 1e-6:
            normal = tuple(value / length for value in normal)
            MESH[material].extend((vertex, normal) for vertex in (start, a, b))


def solid(material, vertices):
    for quad in QUADS:
        face(material, *(vertices[i] for i in quad))


def box(material, x, y, z, w, h, d):
    a, b, c = w / 2, h / 2, d / 2
    corners = ((-a, -b, -c), (a, -b, -c), (a, -b, c), (-a, -b, c),
               (-a, b, -c), (a, b, -c), (a, b, c), (-a, b, c))
    solid(material, [(x + dx, y + dy, z + dz) for dx, dy, dz in corners])


def cross(a, b):
    x, y, z = a
    u, v, w = b
    return y * w - z * v, z * u - x * w, x * v - y * u


def unit(v):
    length = math.hypot(*v)
    return tuple(value / length for value in v)


def prism(material, start, end, a, b, sides=6):
    axis = unit(delta(end, start))
    side = unit(cross(axis, (0, 1, 0) if abs(axis[1]) < .95 else (1, 0, 0)))
    up = cross(axis, side)
    caps = [[tuple(coord + a * dx * math.cos(turn) + b * dy * math.sin(turn)
                   for coord, dx, dy in zip(center, side, up))
             for turn in (i * math.tau / sides for i in range(sides))]
            for center in (start, end)]
    face(material, *caps[0][::-1])
    face(material, *caps[1])
    for i in range(sides):
        j = (i + 1) % sides
        face(material, caps[0][i], caps[0][j], caps[1][j], caps[1][i])


def hull(material, outline, bottom, top, inset=.84):
    area = sum(x*w - z*y for (x, z), (y, w) in zip(outline, outline[1:] + outline[:1]))
    if area < 0:
        outline = outline[::-1]
    cx = sum(x for x, _ in outline) / len(outline)
    cz = sum(z for _, z in outline) / len(outline)
    low = [(x, bottom, z) for x, z in outline]
    high = [(cx + (x - cx) * inset, top, cz + (z - cz) * inset) for x, z in outline]
    face(material, *low)
    face(material, *high[::-1])
    for i, start in enumerate(low):
        j = (i + 1) % len(low)
        face(material, start, high[i], high[j], low[j])


def form(material, x, y, z, radii, sides=12):
    a, b, c = radii
    bottom = (x, y - b, z)
    top = (x, y + b, z)
    rings = [[(x + a * width * math.cos(angle), y + b * height,
               z + c * width * math.sin(angle)) for angle in (i * math.tau / sides for i in range(sides))]
             for width, height in ((.67, -.73), (.98, -.24), (.93, .4), (.64, .77))]
    for i in range(sides):
        j = (i + 1) % sides
        face(material, bottom, rings[0][i], rings[0][j])
        for low, high in zip(rings, rings[1:]):
            face(material, low[i], high[i], high[j], low[j])
        face(material, rings[-1][i], top, rings[-1][j])


def plating():
    image = Image.new("RGB", (256, 256), (137, 151, 163))
    draw = ImageDraw.Draw(image)
    for j in range(4):
        y = j * 64
        for i in range(2):
            x = i * 128
            tone = 132 + (j * 5 + i * 11) % 19
            draw.rectangle((x + 2, y + 2, x + 125, y + 62), fill=(tone, tone + 10, tone + 17))
            draw.line((x + 2, y + 63, x + 125, y + 63), fill=(81, 94, 105), width=1)
            draw.line((x + 2, y + 2, x + 125, y + 2), fill=(183, 193, 198), width=1)
            for dx in (9, 117):
                draw.ellipse((x+dx-2, y+7, x+dx+1, y+10), fill=(92, 105, 117))
    output = BytesIO()
    image.save(output, format="PNG", optimize=True)
    return output.getvalue()


def projected_uv(vertex, normal):
    x, y, z = vertex
    nx, ny, nz = map(abs, normal)
    if ny >= max(nx, nz):
        return x / 1.45, z / 1.05
    return ((z if nx > nz else x) / 1.45, y / 1.16)


def write(filename, materials=None, texture=False, surface_texture=None, vertex_color=None):
    data = bytearray()
    views, accessors, primitives, surfaces = [], [], [], []

    def accessor(vectors):
        offset = len(data)
        fmt = "<" + "f" * len(vectors[0])
        for v in vectors:
            data.extend(struct.pack(fmt, *v))
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data) - offset, "target": 34962})
        accessors.append({"bufferView": len(views) - 1, "componentType": 5126,
                          "count": len(vectors), "type": f"VEC{len(vectors[0])}",
                          "min": [min(axis) for axis in zip(*vectors)],
                          "max": [max(axis) for axis in zip(*vectors)]})
        return len(accessors) - 1

    for name, geometry in MESH.items():
        if not geometry:
            continue
        positions, normals = zip(*geometry)
        attributes = {"POSITION": accessor(positions), "NORMAL": accessor(normals)}
        if vertex_color is not None:
            colors = [vertex_color(name, position, normal) for position, normal in geometry]
            attributes["COLOR_0"] = accessor(colors)
        if materials is not None:
            material = materials[name]
            if surface_texture and name in surface_texture[1]:
                uv = surface_texture[2] if len(surface_texture) > 2 else projected_uv
                attributes["TEXCOORD_0"] = accessor([uv(p, n) for p, n in geometry])
                pbr = {**material["pbrMetallicRoughness"], "baseColorTexture": {"index": 0}}
                material = {**material, "pbrMetallicRoughness": pbr}
        else:
            base, emissive = PALETTE[name]
            material = {"name": name, "doubleSided": True, "pbrMetallicRoughness": {
                "baseColorFactor": [*base, 1], "metallicFactor": .23, "roughnessFactor": .58},
                "emissiveFactor": emissive}
            if texture and name in ("steel", "trim"):
                attributes["TEXCOORD_0"] = accessor([projected_uv(p, n) for p, n in geometry])
                material["pbrMetallicRoughness"]["baseColorTexture"] = {"index": 0}
        primitives.append({"attributes": attributes, "material": len(surfaces), "mode": 4})
        surfaces.append(material)

    document = {"asset": {"version": "2.0", "generator": "Orbital Foundry Meridian transit modeler"},
                "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": filename}],
                "meshes": [{"primitives": primitives}], "materials": surfaces,
                "accessors": accessors, "bufferViews": views}
    if texture:
        pixels = plating()
        views.append({"buffer": 0, "byteOffset": len(data), "byteLength": len(pixels)})
        data.extend(pixels)
        data.extend(b"\0" * (-len(data) % 4))
        document["images"] = [{"bufferView": len(views) - 1, "mimeType": "image/png"}]
        document["textures"] = [{"source": 0}]
    elif surface_texture:
        document["images"] = [{"uri": surface_texture[0]}]
        document["textures"] = [{"source": 0}]
    document["buffers"] = [{"byteLength": len(data)}]
    metadata = json.dumps(document, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    path = ROOT / f"{filename}.glb"
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, len(metadata) + len(data) + 28)
                     + struct.pack("<I4s", len(metadata), b"JSON") + metadata
                     + struct.pack("<I4s", len(data), b"BIN\0") + data)
    print(f"{path.name}: {sum(len(vertices) for vertices in MESH.values()) // 3:,} triangles")
    MESH.clear()


def dock_outline(x, z, w, d, cut):
    return [
        (x-w/2+cut, z-d/2), (x+w/2-cut, z-d/2), (x+w/2, z-d/2+cut), (x+w/2, z+d/2-cut),
        (x+w/2-cut, z+d/2), (x-w/2+cut, z+d/2), (x-w/2, z+d/2-cut), (x-w/2, z-d/2+cut),
    ]


def station():
    hull("dark", dock_outline(0, 0, 3.30, 4.55, .22), -.07, .19, 1)
    hull("steel", dock_outline(0, 0, 3.30, 4.55, .22), .17, .24, .98)
    for x, z in ((0, -2.22), (0, 2.22)):
        box("trim", x, .10, z, 1.25, .13, .30)
        box("ivory", x, .17, z, 1.25, .016, .07)
    for i in range(-8, 9):
        box("dark", 1.40, .246, i * .23, .16, .014, .035)
    for x in (-1.39, 1.35):
        for z in (-1.95, 1.80):
            box("trim", x, .29, z, .30, .11, .35)
            prism("steel", (x, .27, z), (x, 2.42, z), .10, .10, 8)
            box("copper", x, .74, z, .22, .07, .22)
            prism("trim", (x, 2.18, z), (x*.66, 2.67, z), .055, .062)
    for z in (-2, -.75, .53, 1.79):
        profile = [(-1.53, 2.36, z), (-1.22, 2.68, z), (-.62, 2.91, z),
                   (.11, 2.98, z), (.86, 2.79, z), (1.54, 2.38, z)]
        for previous, current in zip(profile, profile[1:]):
            prism("trim", previous, current, .067, .068, 8)
        height = [2.36, 2.68, 2.91, 2.98, 2.79, 2.38]
        xx = [-1.53, -1.22, -.62, .11, .86, 1.54]
        if z >= 1.7:
            continue
        for i in range(5):
            mat = "teal" if i in (1, 3) else "steel"
            face(mat, (xx[i], height[i]-.035,z+.04), (xx[i],height[i]-.035,z+1.22),
                 (xx[i+1],height[i+1]-.035,z+1.22), (xx[i+1],height[i+1]-.035,z+.04))
    for x, y in ((-1.53, 2.36), (-.62, 2.91), (1.54, 2.38)):
        prism("dark", (x,y,-2.15), (x,y,1.96), .055, .055)
    # Canal-side safety rail and signs make this a location rather than a backdrop flat.
    for z in (-2.06, -1.42, -.78, -.17, .46, 1.13, 1.78, 2.16):
        prism("steel", (1.55, .24, z), (1.55, 1.00, z), .035, .035)
    prism("trim", (1.55,.99,-2.14), (1.55,.99,2.22), .044, .044)
    prism("trim", (1.55,.68,-2.14), (1.55,.68,2.22), .024, .024)
    for z in (-.5, .55):
        box("steel", -1.00, .40, z, .11, .34, .095)
    box("copper", -1.03, .59, .02, .34, .09, 1.55)
    box("ivory", -1.18, .83, .02, .07, .29, 1.55)
    box("dark", -1.21, 1.00, -1.20, .45, 1.48, .30)
    box("trim", -1.21, 1.53, -1.20, .50, .45, .32)
    box("dark", -.32, 2.31, -2.055, 1.47, .37, .145)
    box("ivory", -.32, 2.31, -2.135, 1.34, .282, .038)
    box("dark", -.25, 2.31, -2.159, 1.17, .218, .015)
    # Frame the boarding sign and shelter roof with colored enamel and underside ribs.
    for x in (-1.43, 1.43):
        prism("copper", (x, 2.40, -2.09), (x, 2.40, 1.96), .022, .023, 4)
        prism("dark", (x, 2.33, -2.12), (x, 2.33, 1.99), .037, .049, 4)
    for z in (-1.46, -.24, .99):
        prism("steel", (-1.10, 2.50, z), (1.06, 2.50, z), .030, .048, 4)
        box("copper", .19, 2.454, z, .67, .019, .095)
    for z in (-1.80, 1.80):
        box("copper", -1.30, .43, z, .13, .30, .30)
        box("dark", -1.214, .46, z, .046, .16, .18)
    write("colony-station", texture=True)

    for z in (-1.94, -.64, .69, 1.90):
        box("light_warm", -.80, 2.58, z, .42, .043, .12)
        box("light_ivory", .68, 2.60, z, .30, .043, .11)
    for z in (-1.74, -1.27, -.80, -.31, .21, .72, 1.23, 1.74):
        box("light_cyan", 1.44, .257, z, .021, .013, .30)
    box("light_cyan", -1.21, 1.56, -1.372, .32, .235, .023)
    # The small 07 sign works as an icon even when seen across the canal.
    for x, y, w, h in ((-.32, 2.379, .094, .017), (-.32, 2.24, .094, .017),
                       (-.366, 2.309, .018, .127), (-.274, 2.309, .018, .127),
                       (-.132, 2.379, .092, .017), (-.089, 2.310, .016, .122)):
        box("light_ivory", -.47 - x, y, -2.17, w, h, .010)
    write("colony-station-lights")


def civilian(child=False):
    coat = "yellow" if child else "teal"
    # Tapered layered clothes and the bent elbows keep both silhouettes legible.
    for side in (-1, 1):
        x = side * (.083 if child else .112)
        prism("dark", (x*1.14, .10, .023*side), (x, .77, .016), .070, .085, 7)
        hull("rubber", dock_outline(x*1.14, .038+side*.024, .18, .31, .034), .03, .16, .86)
        prism("steel", (x*1.08,.27,.016), (x,.45,.02), .078, .083, 7)
    hull(coat, dock_outline(0,.014,.43,.295,.055), .75, 1.29, 1.10)
    hull("dark", dock_outline(0,.02,.41,.28,.05), .715, .77, 1.05)
    hull(coat, dock_outline(0,.021,.53,.29,.05), 1.23, 1.38, .76)
    prism("skin", (0, 1.335, .025), (0, 1.456, .032), .068, .070, 9)
    form("skin", 0,1.56,.050,(.139,.177,.128))
    form("hair", 0,1.641,-.003,(.144,.120,.117))
    form("hair", 0,1.56,-.069,(.138,.122,.076))
    # Cheek/ear highlights.
    for side in (-1, 1):
        form("skin", side*.133,1.554,.024,(.026,.048,.031),8)
    for side in (-1, 1):
        shoulder = (side*.25,1.26,.024)
        elbow = (side*.32,1.04,.076 if side < 0 else .03)
        wrist = (side*.278,.89,.179 if side < 0 else .119)
        prism(coat, shoulder, elbow, .077,.086,7)
        prism(coat, elbow, wrist, .063,.067,7)
        form("skin", wrist[0],wrist[1]-.011,wrist[2]+.017,(.042,.064,.043),8)
    if child:
        box("ivory",0,1.025,-.166,.32,.342,.16)
        hull("copper", dock_outline(0,-.2,.32,.177,.045), .92, 1.22, .82)
        box("light_cyan",0,1.005,-.29,.13,.035,.014)
    else:
        prism("copper", (-.16,1.36,.153), (.14,.86,.178), .030,.019)
        prism("copper", (-.16,1.36,-.12), (.14,.86,-.17), .030,.019)
        hull("copper", dock_outline(.23,-.148,.21,.223,.035), .76, 1.04,.78)
        box("ivory",.075,1.23,-.147,.045,.045,.018)
    write("colony-civil-child" if child else "colony-civil-adult")


def ferry():
    outline = [(-.34,.77), (-.23,1.15), (.23,1.15), (.34,.77), (.39,.27), (.37,-.78),
               (.25,-.93), (-.25,-.93), (-.37,-.78), (-.39,.27)]
    hull("dark", outline, -.04, .12, .95)
    hull("teal", outline, .12, .25, .98)
    box("ivory",0,.273,.08,.60,.052,1.15)
    hull("glass", dock_outline(0,.33,.52,.82,.15), .28,.57,.87)
    hull("steel", dock_outline(0,.32,.57,.76,.145), .56,.625,.80)
    box("copper",0,.47,-.38,.33,.27,.35)
    for side in (-1,1):
        for z in (-.72,-.29,.22,.67):
            box("trim",side*.356,.194,z,.10,.095,.13)
        for z in (-.12,.18,.46,.62):
            box("teal",side*.221,.458,z,.034,.085,.11)
        box("light_cyan",side*.16,.23,1.045,.104,.057,.032)
        box("ivory",side*.365,.154,-.08,.021,.057,.67)
        box("light_warm",side*.14,.202,-.887,.08,.056,.024)
    write("colony-ferry")


def power_grid():
    content = (ROOT / "colony-network.glb").read_bytes()
    json_size, = struct.unpack_from("<I", content, 12)
    document = json.loads(content[20:20+json_size])
    binary = memoryview(content)[28+json_size:]
    regions = [defaultdict(list) for _ in range(3)]

    def vectors(accessor):
        a = document["accessors"][accessor]
        view = document["bufferViews"][a["bufferView"]]
        offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        formats = {(5126, "VEC3"): "<fff", (5123, "SCALAR"): "<H", (5125, "SCALAR"): "<I"}
        fmt = formats[(a["componentType"], a["type"])]
        length = struct.calcsize(fmt) * a["count"]
        return list(struct.iter_unpack(fmt, binary[offset:offset+length]))

    for primitive in document["meshes"][0]["primitives"]:
        points = vectors(primitive["attributes"]["POSITION"])
        normals = vectors(primitive["attributes"]["NORMAL"])
        indices = [value[0] for value in vectors(primitive["indices"])]
        for start in range(0, len(indices), 3):
            ids = indices[start:start+3]
            x = sum(points[i][0] for i in ids) / 3
            z = sum(points[i][2] for i in ids) / 3
            distance = max(abs(x), abs(z))
            sector = 0 if distance < 6.5 else 1 if distance < 12 else 2
            regions[sector][primitive["material"]].extend((points[i], normals[i]) for i in ids)
    for i, region in enumerate(regions):
        MESH.update(region)
        write(f"colony-lights-{i + 1}", materials=document["materials"])


def cladding_texture():
    """A shared pattern of painted panels, seams, runoff and fasteners."""
    size = 512
    rng = random.Random(722)
    noise = Image.new("L", (32, 32))
    noise.putdata([rng.randrange(171, 231) for _ in range(32 * 32)])
    washed = noise.resize((size, size), Image.Resampling.BICUBIC)
    image = Image.merge("RGB", (washed, washed, washed))
    draw = ImageDraw.Draw(image, "RGB")
    for row in range(4):
        y = row * 128
        draw.line((0, y, size - 1, y), fill=(112, 112, 112), width=3)
        draw.line((0, y + 4, size - 1, y + 4), fill=(225, 225, 225), width=2)
        draw.line((0, y + 109, size - 1, y + 109), fill=(169, 169, 169), width=2)
        for x in range(64 * (row % 2), size, 128):
            draw.line((x, y + 6, x, y + 105), fill=(143, 143, 143), width=2)
            for offset in (8, 116):
                xp = (x + offset) % size
                draw.ellipse((xp - 2, y + 12, xp + 2, y + 16), fill=(124, 124, 124))
                draw.ellipse((xp - 2, y + 99, xp + 2, y + 103), fill=(141, 141, 141))
            for j in range(5):
                xp = (x + 29 + 11 * j) % size
                draw.line((xp, y + 118, xp + 5, y + 118), fill=(145, 145, 145), width=2)
    image.save(ROOT / "colony-cladding.png", optimize=True)


def read_city_model(name):
    path = ROOT / f"{name}.glb"
    source = path.read_bytes()
    json_size, = struct.unpack_from("<I", source, 12)
    doc = json.loads(source[20:20+json_size])
    data = bytearray(source[28+json_size:])
    # Rebuild from the original positions and materials if the detail pass was already applied.
    saved = doc.get("extras", {}).pop("meridianDetail", None)
    if saved:
        del data[saved["buffer"]:]
        del doc["accessors"][saved["accessors"]:]
        del doc["bufferViews"][saved["views"]:]
        del doc["materials"][saved["materials"]:]
        del doc["meshes"][0]["primitives"][saved["primitives"]:]
        for part in doc["meshes"][0]["primitives"]:
            part["attributes"].pop("TEXCOORD_0", None)
        for material, base in zip(doc["materials"], saved["colors"]):
            pbr = material["pbrMetallicRoughness"]
            pbr.pop("baseColorTexture", None)
            pbr["baseColorFactor"] = base
    return path, doc, data


def city_vectors(doc, data, index):
    accessor = doc["accessors"][index]
    view = doc["bufferViews"][accessor["bufferView"]]
    offset = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
    fmt = {(5126, "VEC3"): "<fff", (5123, "SCALAR"): "<H", (5125, "SCALAR"): "<I"}
    fmt = fmt[(accessor["componentType"], accessor["type"])]
    length = struct.calcsize(fmt) * accessor["count"]
    return list(struct.iter_unpack(fmt, data[offset:offset+length]))


def roof_surfaces(parts):
    """Join roof triangles by shared corners in each horizontal plane."""
    by_level = defaultdict(list)
    for positions, normals, indices in parts:
        for start in range(0, len(indices), 3):
            corners = indices[start:start+3]
            if not all(normals[i][1] > .99 and positions[i][1] > 1.03 for i in corners):
                continue
            level = round(positions[corners[0]][1], 3)
            by_level[level].append({(round(positions[i][0], 3), round(positions[i][2], 3)) for i in corners})
    roofs = []
    for height, sets in sorted(by_level.items(), reverse=True):
        islands = []
        for corners in sets:
            touching = [island for island in islands if len(corners & island) >= 2]
            for island in touching:
                corners.update(island)
                islands.remove(island)
            islands.append(corners)
        for island in islands:
            u, v = zip(*island)
            w, d = max(u) - min(u), max(v) - min(v)
            x, z = (min(u) + max(u)) / 2, (min(v) + max(v)) / 2
            if w < .48 or d < .48 or any(abs(x - xx) < ww * .52 and abs(z - zz) < dd * .52
                                       for xx, zz, _, ww, dd in roofs):
                continue
            roofs.append((x, z, height, w, d))
    return roofs


def roof_fixtures(parts, seed):
    rng = random.Random(seed)
    roofs = roof_surfaces(parts)
    roofs.sort(key=lambda roof: roof[3] * roof[4], reverse=True)
    for x, z, y, w, d in roofs[:8]:
        style = rng.randrange(3)
        width, depth = min(w * .47, .85), min(d * .48, 1.15)
        if style == 0 and min(w, d) > .82:
            # Paired cooling units with steel fins.
            for sign in (-1, 1):
                xx = x + sign * width * .32
                box("dark", xx, y + .10, z, width * .46, .20, depth)
                box("trim", xx, y + .208, z, width * .50, .045, depth * .93)
                for strip in range(3):
                    box("steel", xx, y + .235, z + (strip - 1) * depth * .24, width * .43, .019, .033)
        elif style == 1:
            # Angled collectors contrast with the flat roof caps.
            box("dark", x, y + .054, z, width * .40, .108, depth * .44)
            for sign in (-1, 1):
                xx = x + sign * width * .58
                points = [(xx - width * .46, y + .075, z - depth * .5),
                          (xx - width * .46, y + .22, z + depth * .5),
                          (xx + width * .46, y + .22, z + depth * .5),
                          (xx + width * .46, y + .075, z - depth * .5)]
                face("glass", *points)
                for first, second in zip(points, points[1:] + points[:1]):
                    prism("trim", first, second, .013, .013, sides=4)
        else:
            material = rng.choice(("steel", "trim", "teal"))
            box("dark", x, y + .06, z, width, .12, depth)
            box(material, x, y + .16, z, width * .75, .18, depth * .72)
            height = .36 + rng.random() * .35
            box("trim", x, y + .20 + height / 2, z, .038, height, .038)
            box("ivory", x, y + .18 + height * .84, z, width * .86, .027, .028)


STREET_LIGHTS = [
    (-8.75, -1.70), (-8.85, 7.75), (-4.32, -16.5), (-4.35, -8.25), (-4.30, 1.7), (-4.32, 9.8),
    (-14.15, -7.94), (14.25, 7.94), (5.58, 7.95),
]


def street_fixtures():
    # Canal rails with openings for Canal 07 and the three crossing decks.
    runs = [(-19.0, -15.5), (-10.7, -8.45), (-2.7, 4.8), (8.35, 11.0), (15.2, 18.8)]
    for x in (-8.04, -5.12):
        for start, end in runs:
            count = math.ceil((end - start) / 1.8)
            for index in range(count + 1):
                z = start + (end - start) * index / count
                box("dark", x, .334, z, .06, .40, .070)
                box("ivory", x, .487, z, .071, .044, .076)
            for y in (.365, .53):
                box("trim", x, y, (start + end) / 2, .033, .036, end - start)
    for x, z in STREET_LIGHTS:
        side = 1 if x < -5.5 else -1
        box("dark", x,.218,z,.23,.37,.22)
        box("trim", x,.91,z,.082,1.56,.074)
        box("steel", x + side * .16,1.69,z,.39,.084,.11)
        box("ivory", x + side * .28,1.646,z,.12,.032,.083)
    for x, z in [(-11.0, -5.4), (-10.58, -3.15), (-4.23, 4.35), (8.48, -8.25), (-14.5, 6.4)]:
        box("dark", x,.23,z,.38,.39,.36)
        box("teal", x,.46,z,.31,.12,.28)
        box("trim", x,.383,z,.40,.025,.38)


def detail_city_model(name, fixtures):
    path, doc, data = read_city_model(name)
    mesh = doc["meshes"][0]["primitives"]
    doc.setdefault("extras", {})["meridianDetail"] = {
        "buffer": len(data), "views": len(doc["bufferViews"]), "accessors": len(doc["accessors"]),
        "materials": len(doc["materials"]), "primitives": len(mesh),
        "colors": [m["pbrMetallicRoughness"]["baseColorFactor"] for m in doc["materials"]],
    }
    doc["images"] = [{"uri": "colony-cladding.png"}]
    doc["samplers"] = [{"wrapS": 10497, "wrapT": 10497, "magFilter": 9729, "minFilter": 9987}]
    doc["textures"] = [{"source": 0, "sampler": 0}]

    def float_attribute(values):
        start = len(data)
        size = len(values[0])
        for item in values:
            data.extend(struct.pack("<" + "f" * size, *item))
        doc["bufferViews"].append({"buffer": 0, "byteOffset": start,
                                  "byteLength": len(data) - start, "target": 34962})
        doc["accessors"].append({
            "bufferView": len(doc["bufferViews"]) - 1, "count": len(values),
            "componentType": 5126, "type": f"VEC{size}",
            "min": [min(axis) for axis in zip(*values)], "max": [max(axis) for axis in zip(*values)],
        })
        return len(doc["accessors"]) - 1

    parts = []
    for part in mesh:
        attributes = part["attributes"]
        pos = city_vectors(doc, data, attributes["POSITION"])
        normals = city_vectors(doc, data, attributes["NORMAL"])
        indices = [index for index, in city_vectors(doc, data, part["indices"])]
        parts.append((pos, normals, indices))
        # Skip striping and water. Their flatter surfaces retain the lighting contrast.
        material = doc["materials"][part["material"]]
        suffix = int(material["name"].rsplit(" ", 1)[-1])
        if name == "colony-streets" and suffix in (3, 4, 7, 8, 9):
            continue
        attributes["TEXCOORD_0"] = float_attribute([projected_uv(point, normal) for point, normal in zip(pos, normals)])
        pbr = material["pbrMetallicRoughness"]
        if "baseColorTexture" not in pbr:
            pbr["baseColorFactor"] = [min(1, channel * 1.33) for channel in pbr["baseColorFactor"][:3]] + [1]
            pbr["baseColorTexture"] = {"index": 0}

    fixtures(parts)
    for material, vertices in MESH.items():
        pos, normals = zip(*vertices)
        attributes = {"POSITION": float_attribute(pos), "NORMAL": float_attribute(normals)}
        base, emission = PALETTE[material]
        mesh.append({"attributes": attributes, "material": len(doc["materials"]), "mode": 4})
        doc["materials"].append({"name": "Meridian fixture " + material, "emissiveFactor": emission,
                                 "pbrMetallicRoughness": {"baseColorFactor": [*base, 1], "metallicFactor": .18, "roughnessFactor": .63}})
    MESH.clear()
    doc["buffers"][0]["byteLength"] = len(data)
    metadata = json.dumps(doc, separators=(",", ":")).encode()
    metadata += b" " * (-len(metadata) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, len(metadata) + len(data) + 28)
                     + struct.pack("<I4s", len(metadata), b"JSON") + metadata
                     + struct.pack("<I4s", len(data), b"BIN\0") + data)
    print(f"{path.name}: {len(mesh)} surfaces and shared cladding")


def city_detail():
    cladding_texture()
    for x, z in STREET_LIGHTS:
        side = 1 if x < -5.5 else -1
        box("light_warm", x + side * .28, 1.635, z, .116, .018, .08)
    for z in (-12.4, -7.0, 7.0, 12.4):
        for x in (-8.11, -5.10):
            box("light_cyan", x, .115, z, .068, .024, .73)
    write("colony-signage")
    detail_city_model("colony-streets", lambda _: street_fixtures())
    for index in range(9):
        detail_city_model(f"colony-district-{index}", lambda parts: roof_fixtures(parts, index))

    def tower_fixtures(_):
        for sign in (-1, 1):
            for level in (1.62, 2.44, 3.26, 4.07):
                box("dark", sign * .57, level, -.88, .098, .33, .095)
                box("trim", sign * .57, level - .13, -.934, .11, .033, .045)
            box("steel", sign * .49, 5.76, 0, .07, 1.07, .073)
            box("trim", sign * .49, 6.27, 0, .18, .075, .17)
        for x in (-.98, .98):
            box("dark", x, .36, -1.43, .35, .35, .11)
            box("trim", x, .43, -1.50, .19, .16, .08)

    detail_city_model("colony-tower", tower_fixtures)


if __name__ == "__main__":
    if "--city-detail" in sys.argv:
        city_detail()
    else:
        station()
        civilian()
        civilian(child=True)
        ferry()
        power_grid()
